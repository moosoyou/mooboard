import { NextResponse } from "next/server";
import { GUIDELINE_REFERENCE_SOURCES } from "@/lib/biopharma/guidelineMaps";

export const dynamic = "force-dynamic";

type SourceFreshness = {
  body: string;
  title: string;
  url: string;
  baselineVersion: string;
  baselineVerified: string;
  baselineStatus: string;
  status: number | null;
  ok: boolean;
  checkedAt: string;
  lastModified: string | null;
  etag: string | null;
  contentType: string | null;
  contentLength: string | null;
  reviewFlag: "ok" | "source-unreachable";
  note?: string;
};

async function probeSource(source: (typeof GUIDELINE_REFERENCE_SOURCES)[number]): Promise<SourceFreshness> {
  const checkedAt = new Date().toISOString();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    const res = await fetch(source.url, { method: "HEAD", cache: "no-store", signal: controller.signal });
    clearTimeout(timeout);
    return {
      body: source.body,
      title: source.title,
      url: source.url,
      baselineVersion: source.versionOrYear,
      baselineVerified: source.lastVerified,
      baselineStatus: source.status,
      status: res.status,
      ok: res.ok,
      checkedAt,
      lastModified: res.headers.get("last-modified"),
      etag: res.headers.get("etag"),
      contentType: res.headers.get("content-type"),
      contentLength: res.headers.get("content-length"),
      reviewFlag: res.ok ? "ok" : "source-unreachable",
      note: source.note,
    };
  } catch (error) {
    return {
      body: source.body,
      title: source.title,
      url: source.url,
      baselineVersion: source.versionOrYear,
      baselineVerified: source.lastVerified,
      baselineStatus: source.status,
      status: null,
      ok: false,
      checkedAt,
      lastModified: null,
      etag: null,
      contentType: null,
      contentLength: null,
      reviewFlag: "source-unreachable",
      note: String(error),
    };
  }
}

export async function GET() {
  const sources = await Promise.all(GUIDELINE_REFERENCE_SOURCES.map(probeSource));
  const unreachable = sources.filter((source) => !source.ok).length;
  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    sourceCount: sources.length,
    unreachable,
    reviewNeeded: unreachable > 0,
    policy: "External guideline references are live-probed for availability/headers. Treatment pathway nodes are not auto-mutated; changed or unreachable sources should trigger human source audit before copy changes.",
    sources,
  });
}
