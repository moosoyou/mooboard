import "server-only";

/**
 * Cheap pre-filter for the change-detector: one batched ClinicalTrials.gov query
 * returning only each trial's `lastUpdatePostDate`. The detector uses this to
 * decide which trials' stamps advanced past the stored snapshot, so it only
 * deep-fetches (via trialDetail.ts) the ones that actually moved.
 */
const UA = "Mooboard/1.0 trial stamps";

export async function getTrialStamps(nctIds: string[]): Promise<Record<string, string | null>> {
  const ids = nctIds
    .map((s) => s.trim().toUpperCase())
    .filter((id) => /^NCT\d{8}$/.test(id))
    .slice(0, 100);
  if (!ids.length) return {};

  const params = new URLSearchParams({
    "filter.ids": ids.join(","),
    fields: "protocolSection.identificationModule.nctId,protocolSection.statusModule.lastUpdatePostDateStruct",
    pageSize: String(ids.length),
    format: "json",
  });
  try {
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`, {
      headers: { "User-Agent": UA },
      next: { revalidate: 0 },
    });
    if (!res.ok) return {};
    const json = (await res.json()) as {
      studies?: { protocolSection?: { identificationModule?: { nctId?: string }; statusModule?: { lastUpdatePostDateStruct?: { date?: string } } } }[];
    };
    const out: Record<string, string | null> = {};
    for (const s of json.studies ?? []) {
      const p = s.protocolSection ?? {};
      const id = p.identificationModule?.nctId;
      if (id) out[id] = p.statusModule?.lastUpdatePostDateStruct?.date ?? null;
    }
    return out;
  } catch {
    return {};
  }
}
