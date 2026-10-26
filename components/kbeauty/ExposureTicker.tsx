import type { Company } from "@/lib/kbeauty/types";

/**
 * A ticker as `exposureOf` gives it: where it belongs to a listed GROUP above
 * an unlisted owner (`via`), the group is named first, faint — "via CJ Corp
 * 001040.KS" — as the History scorecard and owner cards print it. A bare
 * ticker beside "CJ Olive Young" read as the owner itself being listed
 * (BIOHEAL BOH's row on Today, Japan). Each part keeps to one line, so a
 * narrow rail breaks between "via CJ Corp" and the ticker, never inside them.
 */
export function ExposureTicker({ ticker, via, className = "" }: { ticker: string; via?: Pick<Company, "nameEn">; className?: string }) {
  return (
    <>
      {via && <span className={`whitespace-nowrap text-text-faint ${className}`}>via {via.nameEn}</span>}
      {via && " "}
      <span className={`num whitespace-nowrap text-tradable ${className}`}>{ticker}</span>
    </>
  );
}
