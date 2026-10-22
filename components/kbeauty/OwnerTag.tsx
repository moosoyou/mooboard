"use client";

import { EXPRESSION_CHIP, ownerEstablished } from "@/lib/kbeauty/signal";
import type { OwnerChip } from "@/lib/kbeauty/trackRecord";
import { ExposureTicker } from "./ExposureTicker";
import { CompanyName } from "./ReferenceLinks";

/**
 * A brand's owner as the board names it beside a listing — the Shelf lede's
 * rendering, shared with Shelf · Track record: the owner's name (it opens the
 * Reference profile) and the ticker that carries the brand, its listed group
 * named first when the ticker is the group's ("via CJ Corp 001040.KS"), held
 * together on one line; or, with no ticker, the ownership chip (IPO pending
 * dashed blue, private grey), held to the name the same way. An owner whose
 * parent is not established renders nothing: no "NOT VERIFIED" chip beside a
 * listing.
 *
 * The chip is one box: its label never breaks ("IPO" / "PENDING" drew as two
 * dashed boxes at 390). A chip that names the entity preparing to list ("IPO
 * PENDING · via GOODAI GLOBAL INC.") is too long to hold beside the name at
 * 320, so it is an inline block of its own: its label held, the "via" free to
 * wrap inside the one box.
 *
 * `stacked`: the owner's name over its ticker or chip, each on a line of its
 * own — for a narrow cell (the Track record's brand table on a phone), where
 * the one-line unit would set the column's width.
 */
export function OwnerTag({ owner, stacked = false }: { owner: OwnerChip; stacked?: boolean }) {
  if (!ownerEstablished(owner)) return null;
  const name = (
    <CompanyName id={owner.id} className="text-text-dim">
      {owner.name}
    </CompanyName>
  );
  if (owner.ticker) {
    const ticker = <ExposureTicker ticker={owner.ticker} via={owner.viaName ? { nameEn: owner.viaName } : undefined} />;
    if (stacked)
      return (
        <>
          <span className="block">{name}</span>
          <span className="block">{ticker}</span>
        </>
      );
    return (
      // The owner's name and its ticker in one no-wrap unit: a no-break space does not hold a button (CompanyName), and
      // the ticker is ExposureTicker's own text, which keepTogetherIn does not see ("APR Corp" / "278470.KS · …" at 390).
      <span className="whitespace-nowrap">
        {name} {ticker}
      </span>
    );
  }
  const c = EXPRESSION_CHIP[owner.expression];
  const via = owner.pendingViaName;
  const chip = (
    <span
      className={`${via ? "inline-block max-w-full" : "whitespace-nowrap"} rounded-full border px-1 text-micro font-semibold tracking-wider ${c.cls}`}
      title={via ? `${via} is the entity preparing to list, not ${owner.name}.` : c.title}
    >
      {via ? (
        <>
          <span className="whitespace-nowrap">{c.label}</span>
          {` · via ${via}`}
        </>
      ) : (
        c.label
      )}
    </span>
  );
  if (stacked)
    return (
      <>
        <span className="block">{name}</span>
        <span className="block">{chip}</span>
      </>
    );
  if (via)
    return (
      <>
        {name} {chip}
      </>
    );
  return (
    // The owner's name and its chip in one unit, as the ticker is held: "GOODAI GLOBAL INC." / "IPO PENDING" no longer part.
    <span className="whitespace-nowrap">
      {name} {chip}
    </span>
  );
}
