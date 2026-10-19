import zlib from "node:zlib";

/**
 * Test helper: a ZIP built in memory, as the NFDH host serves one (deflated
 * entries, a central directory, optionally ZIP64 sizes) — for the reader's and
 * the refresh's tests (importNfdh.test.ts, importBackfill.test.ts).
 */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * A ZIP of `files`, deflated. `zip64`: the directory gives the sizes as 0xFFFFFFFF and the real ones in a ZIP64 extra field, as
 * the monthly file's does. `localExtra`: bytes of extra field in each LOCAL header only (the reader must skip what the local
 * header says, not what the directory says).
 */
export function makeZip(files: { name: string; text: string }[], opts: { zip64?: boolean; localExtra?: number } = {}): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const data = Buffer.from(f.text, "utf8");
    const comp = zlib.deflateRawSync(data);
    const name = Buffer.from(f.name, "utf8");
    const crc = crc32(data);
    const extra = Buffer.alloc(opts.localExtra ?? 0, 0x20);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE((12 << 11) | (3 << 5) | 6, 10);
    local.writeUInt16LE(((2026 - 1980) << 9) | (7 << 5) | 7, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(extra.length, 28);
    parts.push(local, name, extra, comp);
    const z64 = Buffer.alloc(opts.zip64 ? 20 : 0);
    if (opts.zip64) {
      z64.writeUInt16LE(0x0001, 0);
      z64.writeUInt16LE(16, 2);
      z64.writeBigUInt64LE(BigInt(data.length), 4);
      z64.writeBigUInt64LE(BigInt(comp.length), 12);
    }
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(45, 4);
    cen.writeUInt16LE(45, 6);
    cen.writeUInt16LE(8, 10);
    cen.writeUInt16LE((12 << 11) | (3 << 5) | 6, 12);
    cen.writeUInt16LE(((2026 - 1980) << 9) | (7 << 5) | 7, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(opts.zip64 ? 0xffffffff : comp.length, 20);
    cen.writeUInt32LE(opts.zip64 ? 0xffffffff : data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt16LE(z64.length, 30);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name, z64);
    offset += local.length + name.length + extra.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

