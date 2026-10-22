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
 * dashed blue, private grey). An owner whose parent is not established renders
 * nothing: no "NOT VERIFIED" chip beside a listing.
 */
export function OwnerTag({ owner }: { owner: OwnerChip }) {
  if (!ownerEstablished(owner)) return null;
  if (owner.ticker)
    return (
      // The owner's name and its ticker in one no-wrap unit: a no-break space does not hold a button (CompanyName), and
      // the ticker is ExposureTicker's own text, which keepTogetherIn does not see ("APR Corp" / "278470.KS · …" at 390).
      <span className="whitespace-nowrap">
        <CompanyName id={owner.id} className="text-text-dim">
          {owner.name}
        </CompanyName>{" "}
        <ExposureTicker ticker={owner.ticker} via={owner.viaName ? { nameEn: owner.viaName } : undefined} />
      </span>
    );
  const chip = EXPRESSION_CHIP[owner.expression];
  return (
    <>
      <CompanyName id={owner.id} className="text-text-dim">
        {owner.name}
      </CompanyName>{" "}
      <span
        className={`rounded-full border px-1 text-micro font-semibold tracking-wider ${chip.cls}`}
        title={owner.pendingViaName ? `${owner.pendingViaName} is the entity preparing to list, not ${owner.name}.` : chip.title}
      >
        {chip.label}
        {owner.pendingViaName && ` · via ${owner.pendingViaName}`}
      </span>
    </>
  );
}
