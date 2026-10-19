import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";
import { IMPORT_USER_AGENT } from "./importSource";

/**
 * Reading one CSV out of a large ZIP on a web host without downloading the
 * whole archive into memory or onto disk — the National Freight Data Hub's
 * import files (importSource.ts, Australia): ~450 MB each, ~4.4 GB of CSV once
 * inflated. Node-only (zlib, streams); the cron and the backfill use it, the
 * page never does.
 *
 *  1. HEAD: the file's size.
 *  2. Its last ~64 kB by byte range: the ZIP's end record and central
 *     directory (ZIP64 included — the monthly entry's sizes are in a ZIP64
 *     extra field). Each entry's CRC-32, size and date come from here, so a
 *     run can tell a file it has already read WITHOUT downloading it
 *     (`zipEntryTag`). Two small calls.
 *  3. The one entry, by byte range, as a stream: its local header skipped,
 *     exactly its compressed bytes inflated (raw deflate), and the request
 *     cut off after them. Only the header line and the lines holding a needle
 *     are decoded and handed on — the 553.20 rows; every other line is passed
 *     over as bytes. The inflated length must be the directory's, or the read
 *     failed (a cut-off download is never read as a complete file).
 *
 * Byte ranges are required: the blob host answers them with 206 (explicit
 * ranges; it ignores suffix ranges, "bytes=-N", so the size comes from HEAD).
 * A host that answers a range with the whole file (200) is refused rather than
 * read — that would be the whole archive in memory for the directory alone.
 *
 * A call that gets no answer THROWS (as fetch does); an answer that is not the
 * one asked for comes back as `{ http }`; a file that is not a ZIP this code
 * knows, or a sink that stops (a parser meeting a layout it does not know),
 * comes back as `{ layout }`.
 */

export interface ZipHost {
  /** The file's size in bytes, from a HEAD. */
  size(url: string): Promise<{ status: number; size: number | null }>;
  /** Bytes start..end (inclusive), buffered — small reads only. Status 206 when the range was honoured. */
  bytes(url: string, start: number, end: number): Promise<{ status: number; bytes: Uint8Array | null }>;
  /** Bytes start..end (inclusive) as a stream; `cancel` ends it early. Status 206 when the range was honoured. */
  stream(url: string, start: number, end: number): Promise<{ status: number; body: AsyncIterable<Uint8Array> | null; cancel: () => void }>;
}

/** How long each directory read (the HEAD, the ~66 kB tail range) may take: small reads, kept short so the cron's run fits its 300 s (importRefresh.NFDH_STREAM_TIMEOUT_MS). */
export const ZIP_DIRECTORY_TIMEOUT_MS = 20_000;

/** The real host: fetch with the board's user agent, a timeout on the small reads and `streamTimeoutMs` on the whole entry. */
export function fetchZipHost(streamTimeoutMs: number): ZipHost {
  const headers = (range?: string) => ({ "User-Agent": IMPORT_USER_AGENT, ...(range ? { Range: range } : {}) });
  return {
    async size(url) {
      const res = await fetch(url, { method: "HEAD", headers: headers(), signal: AbortSignal.timeout(ZIP_DIRECTORY_TIMEOUT_MS) });
      const n = Number(res.headers.get("content-length"));
      return { status: res.status, size: res.ok && Number.isFinite(n) && n > 0 ? n : null };
    },
    async bytes(url, start, end) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), ZIP_DIRECTORY_TIMEOUT_MS);
      try {
        const res = await fetch(url, { headers: headers(`bytes=${start}-${end}`), signal: ctl.signal });
        if (res.status !== 206) {
          // Never read a whole archive that was sent in place of a range.
          ctl.abort();
          return { status: res.status, bytes: null };
        }
        return { status: 206, bytes: new Uint8Array(await res.arrayBuffer()) };
      } finally {
        clearTimeout(timer);
      }
    },
    async stream(url, start, end) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), streamTimeoutMs);
      const cancel = () => {
        clearTimeout(timer);
        ctl.abort();
      };
      const res = await fetch(url, { headers: headers(`bytes=${start}-${end}`), signal: ctl.signal });
      if (res.status !== 206 || !res.body) {
        cancel();
        return { status: res.status, body: null, cancel };
      }
      const body = res.body as unknown as AsyncIterable<Uint8Array>;
      return {
        status: 206,
        body: (async function* () {
          try {
            yield* body;
          } finally {
            clearTimeout(timer);
          }
        })(),
        cancel,
      };
    },
  };
}

/** A host serving files held in memory, honouring ranges — for the tests. Unknown URLs answer 404; `calls` lists each request. */
export function memoryZipHost(files: Record<string, Uint8Array>, chunk = 64 * 1024): ZipHost & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async size(url) {
      calls.push(`HEAD ${url}`);
      const f = files[url];
      return f ? { status: 200, size: f.length } : { status: 404, size: null };
    },
    async bytes(url, start, end) {
      calls.push(`GET ${url} ${start}-${end}`);
      const f = files[url];
      return f ? { status: 206, bytes: f.subarray(start, Math.min(end, f.length - 1) + 1) } : { status: 404, bytes: null };
    },
    async stream(url, start, end) {
      calls.push(`GET ${url} ${start}-${end} (stream)`);
      const f = files[url];
      let cancelled = false;
      if (!f) return { status: 404, body: null, cancel: () => {} };
      const last = Math.min(end, f.length - 1);
      return {
        status: 206,
        body: (async function* () {
          for (let at = start; at <= last && !cancelled; at += chunk) yield f.subarray(at, Math.min(last + 1, at + chunk));
        })(),
        cancel: () => {
          cancelled = true;
        },
      };
    },
  };
}

export interface ZipEntry {
  name: string;
  /** 0 stored, 8 deflated. */
  method: number;
  crc32: number;
  compressedSize: number;
  size: number;
  localOffset: number;
  /** The entry's DOS date and time, as written: "2026-07-07T12:03:12". */
  modified: string;
}

export type ZipFailure = { http: number; note: string } | { layout: string };

/** "nfdh:imports.csv@2026-07-07/694dba38" — the entry by its own date and CRC-32: the same bytes always give the same tag, whatever the host says of the file. */
export function zipEntryTag(prefix: string, e: ZipEntry): string {
  return `${prefix}:${e.name}@${e.modified.slice(0, 10)}/${e.crc32.toString(16).padStart(8, "0")}`;
}

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_LOC64 = 0x07064b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;
const MAX32 = 0xffffffff;
/** The end record (22 bytes), a comment of up to 65,535, the ZIP64 locator (20) and record (56). */
const TAIL_BYTES = 22 + 0xffff + 20 + 56;
/** A directory larger than this is not one of these files (each holds a handful of entries). */
const MAX_DIRECTORY = 4 * 1024 * 1024;

function dosDate(date: number, time: number): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${1980 + (date >> 9)}-${p((date >> 5) & 15)}-${p(date & 31)}T${p(time >> 11)}:${p((time >> 5) & 63)}:${p((time & 31) * 2)}`;
}

/** Every entry of a ZIP's central directory, from its tail (and, if the directory starts before the tail, one more range). */
export async function readZipDirectory(host: ZipHost, url: string): Promise<{ ok: true; size: number; entries: ZipEntry[]; calls: number } | ({ ok: false; calls: number } & ZipFailure)> {
  let calls = 1;
  const head = await host.size(url);
  if (head.status !== 200 || head.size == null) return { ok: false, calls, http: head.status, note: `HEAD answered HTTP ${head.status}${head.status === 200 ? " with no length" : ""}` };
  const size = head.size;
  const tailStart = Math.max(0, size - TAIL_BYTES);
  calls++;
  const tail = await host.bytes(url, tailStart, size - 1);
  if (tail.status !== 206 || !tail.bytes) return { ok: false, calls, http: tail.status, note: `a byte range answered HTTP ${tail.status}, not 206` };
  const t = tail.bytes;
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
  let eocd = -1;
  for (let i = t.length - 22; i >= 0; i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, calls, layout: "no ZIP end record in the file's tail" };
  let entries = dv.getUint16(eocd + 10, true);
  let cdSize = dv.getUint32(eocd + 12, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  if (entries === 0xffff || cdSize === MAX32 || cdOffset === MAX32) {
    const loc = eocd - 20;
    if (loc < 0 || dv.getUint32(loc, true) !== SIG_LOC64) return { ok: false, calls, layout: "a ZIP64 end record without its locator" };
    const at = Number(dv.getBigUint64(loc + 8, true)) - tailStart;
    if (at < 0 || at + 56 > t.length || dv.getUint32(at, true) !== SIG_EOCD64) return { ok: false, calls, layout: "the ZIP64 end record is not where its locator says" };
    entries = Number(dv.getBigUint64(at + 32, true));
    cdSize = Number(dv.getBigUint64(at + 40, true));
    cdOffset = Number(dv.getBigUint64(at + 48, true));
  }
  if (cdSize > MAX_DIRECTORY || cdOffset + cdSize > size) return { ok: false, calls, layout: `a central directory of ${cdSize} bytes at ${cdOffset}, in a file of ${size}` };
  let cd: Uint8Array;
  if (cdOffset >= tailStart) cd = t.subarray(cdOffset - tailStart, cdOffset - tailStart + cdSize);
  else {
    calls++;
    const more = await host.bytes(url, cdOffset, cdOffset + cdSize - 1);
    if (more.status !== 206 || !more.bytes) return { ok: false, calls, http: more.status, note: `a byte range answered HTTP ${more.status}, not 206` };
    cd = more.bytes;
  }
  const cv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let k = 0; k < entries; k++) {
    if (p + 46 > cd.length || cv.getUint32(p, true) !== SIG_CEN) return { ok: false, calls, layout: `central directory entry ${k + 1} of ${entries} is not where it should be` };
    const flags = cv.getUint16(p + 8, true);
    const method = cv.getUint16(p + 10, true);
    const time = cv.getUint16(p + 12, true);
    const date = cv.getUint16(p + 14, true);
    const crc32 = cv.getUint32(p + 16, true);
    let compressedSize = cv.getUint32(p + 20, true);
    let size32 = cv.getUint32(p + 24, true);
    const nameLen = cv.getUint16(p + 28, true);
    const extraLen = cv.getUint16(p + 30, true);
    const commentLen = cv.getUint16(p + 32, true);
    let localOffset = cv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nameLen));
    // ZIP64: the sizes and offset that read 0xFFFFFFFF are in extra field 0x0001, in this order.
    let x = p + 46 + nameLen;
    const xEnd = x + extraLen;
    while (x + 4 <= xEnd) {
      const id = cv.getUint16(x, true);
      const len = cv.getUint16(x + 2, true);
      if (id === 0x0001) {
        let q = x + 4;
        const next = () => {
          const v = Number(cv.getBigUint64(q, true));
          q += 8;
          return v;
        };
        if (size32 === MAX32) size32 = next();
        if (compressedSize === MAX32) compressedSize = next();
        if (localOffset === MAX32) localOffset = next();
      }
      x += 4 + len;
    }
    if (flags & 1) return { ok: false, calls, layout: `${name} is encrypted` };
    out.push({ name, method, crc32, compressedSize, size: size32, localOffset, modified: dosDate(date, time) });
    p = xEnd + commentLen;
  }
  return { ok: true, size, entries: out, calls };
}

/** What the stream hands its sink: the header line, then each line holding the needle. A sink that answers a reason stops the read. */
export interface LineSink {
  header(line: string): string | null;
  line(line: string): string | null;
}

class SinkStop extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

const NL = 10;

/**
 * Stream one entry: its compressed bytes inflated, its header line and every
 * line holding `needle` handed to `sink`, in order. Resolves with the
 * inflated byte count — which must be the directory's size — or a failure.
 * Throws when the host stops answering mid-stream (the network, the timeout)
 * or the deflate stream is corrupt: the caller's `error`.
 */
export async function streamZipEntryLines(
  host: ZipHost,
  url: string,
  fileSize: number,
  entry: ZipEntry,
  needle: string,
  sink: LineSink,
): Promise<{ ok: true; bytes: number } | ({ ok: false } & ZipFailure)> {
  if (entry.method !== 0 && entry.method !== 8) return { ok: false, layout: `${entry.name} uses compression method ${entry.method}, not deflate` };
  const end = Math.min(fileSize - 1, entry.localOffset + 30 + 0xffff * 2 + entry.compressedSize - 1);
  const answer = await host.stream(url, entry.localOffset, end);
  if (answer.status !== 206 || !answer.body) return { ok: false, http: answer.status, note: `the entry's byte range answered HTTP ${answer.status}, not 206` };
  const body = answer.body;
  let localBad: string | null = null;

  /** The entry's compressed bytes only: the local header (whose name and extra lengths may differ from the directory's) skipped, the rest cut off. */
  async function* compressed(): AsyncGenerator<Buffer> {
    let head = Buffer.alloc(0);
    let skip = -1;
    let left = entry.compressedSize;
    try {
      for await (const raw of body) {
        let chunk = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
        if (skip < 0) {
          head = Buffer.concat([head, chunk]);
          if (head.length < 30) continue;
          if (head.readUInt32LE(0) !== SIG_LOC) {
            localBad = `no local header for ${entry.name} at ${entry.localOffset}`;
            return;
          }
          skip = 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
          chunk = head;
        }
        if (skip > 0) {
          const s = Math.min(skip, chunk.length);
          chunk = chunk.subarray(s);
          skip -= s;
          if (!chunk.length) continue;
        }
        const take = chunk.subarray(0, Math.min(left, chunk.length));
        left -= take.length;
        if (take.length) yield take;
        if (left === 0) return;
      }
    } finally {
      answer.cancel();
    }
  }

  const needleBuf = Buffer.from(needle, "utf8");
  let bytes = 0;
  try {
    await pipeline(Readable.from(compressed()), entry.method === 8 ? zlib.createInflateRaw() : new PassThrough(), async (inflated: AsyncIterable<Buffer>) => {
      let carry: Buffer = Buffer.alloc(0);
      let headed = false;
      const give = (text: string) => {
        const r = sink.line(text.endsWith("\r") ? text.slice(0, -1) : text);
        if (r) throw new SinkStop(r);
      };
      for await (const chunk of inflated) {
        bytes += chunk.length;
        const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
        let pos = 0;
        if (!headed) {
          const nl = buf.indexOf(NL);
          if (nl < 0) {
            carry = Buffer.from(buf);
            continue;
          }
          const r = sink.header(buf.toString("utf8", 0, nl).replace(/\r$/, ""));
          if (r) throw new SinkStop(r);
          headed = true;
          pos = nl + 1;
        }
        const last = buf.lastIndexOf(NL);
        if (last >= pos) {
          let at = buf.indexOf(needleBuf, pos);
          while (at >= 0 && at < last) {
            const start = Math.max(pos, buf.lastIndexOf(NL, at) + 1);
            const stop = buf.indexOf(NL, at);
            give(buf.toString("utf8", start, stop));
            at = buf.indexOf(needleBuf, stop + 1);
          }
          pos = last + 1;
        }
        // Copied, so a chunk of the stream is never held alive by its last partial line.
        carry = Buffer.from(buf.subarray(pos));
      }
      // A download cut short (a stored entry, or a deflated one cut on a block boundary, which inflation may not notice) is
      // the caller's error before its last line is read: a line cut in two must never be read as a layout change.
      if (bytes !== entry.size) throw new Error(cutShort(entry, bytes));
      if (!headed && carry.length) {
        const r = sink.header(carry.toString("utf8").replace(/\r$/, ""));
        if (r) throw new SinkStop(r);
      } else if (carry.length && carry.includes(needleBuf)) give(carry.toString("utf8"));
    });
  } catch (e) {
    if (e instanceof SinkStop) return { ok: false, layout: e.reason };
    if (localBad) return { ok: false, layout: localBad };
    throw e;
  }
  if (localBad) return { ok: false, layout: localBad };
  if (bytes !== entry.size) throw new Error(cutShort(entry, bytes));
  return { ok: true, bytes };
}

const cutShort = (entry: ZipEntry, bytes: number) => `${entry.name} inflated to ${bytes} bytes, its directory says ${entry.size} — the download was cut short`;
