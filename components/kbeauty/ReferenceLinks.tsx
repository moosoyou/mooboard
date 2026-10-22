"use client";

import { createContext, Fragment, useContext, type ReactNode } from "react";
import type { DataSourceId } from "@/lib/kbeauty/aboutData";
import type { ProfileAnchor } from "@/lib/kbeauty/reference";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";

/**
 * Company and brand NAMES that open the Reference drawer.
 *
 * One rule across the board: a NAME opens the reference profile, a TICKER
 * opens the price chart. Before the drawer, a click anywhere on a listed
 * owner's row left the board for /equity — the only way to learn whose P&L a
 * brand lands in was a separate tab. Names are now real buttons (keyboard and
 * screen-reader reachable, unlike a clickable span), and each one stops the
 * click from reaching the row beneath it, whose own click still selects the
 * ticker as before.
 *
 * Context, not props: the names sit five components deep in panels that
 * already thread `onSelect`, and every one of them would otherwise grow a
 * second callback. Outside a provider a name renders as plain text, so a
 * panel mounted on its own (or in a test) never offers a control that does
 * nothing. A brand the map cannot resolve renders as plain text too — there is
 * no profile to open, and a button that opens "no match" would promise one.
 *
 * Hover and focus take accent-2: opening a drawer is interface state, never
 * a signal hue (see the colour rules in lib/kbeauty/signal.ts).
 */

export interface ReferenceApi {
  /** `anchor` opens the profile scrolled to that section ("breaks": the Long-run disclosure's break list). */
  openCompany: (companyId: string, anchor?: ProfileAnchor) => void;
  /** `asOf` is the date the name was read on, tried after today. */
  openBrand: (brand: string, asOf?: string) => void;
  /** Whether the map can resolve this brand to an owner. */
  hasBrand: (brand: string, asOf?: string) => boolean;
  /** "About the data", opened at one entry — a section's "How this is counted →". */
  openAbout: (entry: DataSourceId) => void;
}

const ReferenceContext = createContext<ReferenceApi | null>(null);
export const ReferenceProvider = ReferenceContext.Provider;
export function useReferenceApi(): ReferenceApi | null {
  return useContext(ReferenceContext);
}

const NAME_LINK =
  "cursor-pointer text-left rounded-sm decoration-dotted underline-offset-2 transition-colors " +
  "hover:text-accent-2 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2";

export function CompanyName({
  id,
  className = "",
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  const api = useReferenceApi();
  if (!api) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      className={`${className} ${NAME_LINK}`}
      title="Open the company profile in Reference"
      onClick={(e) => {
        e.stopPropagation();
        api.openCompany(id);
      }}
    >
      {children}
    </button>
  );
}

export function BrandName({
  brand,
  asOf,
  className = "",
  children,
}: {
  brand: string;
  asOf?: string;
  className?: string;
  children?: ReactNode;
}) {
  const api = useReferenceApi();
  if (!api || !api.hasBrand(brand, asOf)) return <span className={className}>{children ?? brand}</span>;
  return (
    <button
      type="button"
      className={`${className} ${NAME_LINK}`}
      title="Open the owner's profile in Reference"
      onClick={(e) => {
        e.stopPropagation();
        api.openBrand(brand, asOf);
      }}
    >
      {children ?? brand}
    </button>
  );
}

/** A comma-separated run of brand names, each its own link. */
export function BrandList({ brands, asOf, className }: { brands: string[]; asOf?: string; className?: string }) {
  return (
    <span className={className}>
      {brands.map((b, i) => (
        <span key={b}>
          {i > 0 && ", "}
          <BrandName brand={b} asOf={asOf} />
        </span>
      ))}
    </span>
  );
}

/**
 * "How this is counted →": opens Reference › About the data at the entry
 * that defines the section's numbers, thresholds and guards. Outside a
 * provider it renders nothing — a link that cannot open would promise a
 * definition the reader cannot reach.
 */
export function AboutLink({ entry, className = "", children = "How this is counted →" }: { entry: DataSourceId; className?: string; children?: ReactNode }) {
  const api = useReferenceApi();
  if (!api) return null;
  return (
    <button
      type="button"
      className={`${className} ${NAME_LINK} text-label text-text-faint`}
      title="Open the definitions, thresholds and guards in Reference › About the data"
      onClick={(e) => {
        e.stopPropagation();
        api.openAbout(entry);
      }}
    >
      {children}
    </button>
  );
}

/**
 * A label (historyText.turnoverText) whose words "market-wide turnover(s)"
 * open the Amazon entry of About the data, where the rule is stated once: the
 * term is defined where it is read, with no words added. Outside a provider,
 * or with no such words, the text as it is. Its dates and marks are held
 * together (keepTogether) wherever it is printed, across the term's button: "of
 * 8" / "Oct" never splits, nor is "8 Oct." left alone on the last line.
 */
export function TurnoverTerm({ text }: { text: string }) {
  const api = useReferenceApi();
  const parts = text.split(/(market-wide turnovers?)/);
  if (!api || parts.length < 2) return keepTogetherIn(text);
  return keepTogetherIn(
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <button
            type="button"
            key={i}
            className="rounded-sm underline decoration-dotted underline-offset-2 transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
            title="What a market-wide turnover is, and which readings say so — Reference › About the data"
            onClick={(e) => {
              e.stopPropagation();
              api.openAbout("amazon");
            }}
          >
            {p}
          </button>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>,
  );
}
