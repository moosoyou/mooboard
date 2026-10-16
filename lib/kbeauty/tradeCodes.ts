import type { Period } from "./tradePeriods";

/**
 * What the Exports tab counts as "cosmetics", declared line by line.
 * Client-safe: the UI reads labels and tooltips from here, the cron reads the
 * code list, the fold reads the buckets. One declaration, so the three cannot
 * disagree about what a bucket contains.
 *
 * THE BASKET IS KCII's 33 HSK10 LINES (the Korea Cosmetic Industry Institute's
 * export basket, 2025 edition, transcribed from kcii.re.kr on 2026-09-28). In
 * 2025 its codes summed to within ~$1mn of MOTIE's MTI 2273 (cosmetics) total
 * (MOTIE release 2026-05-06); MOTIE's MTI-to-HSK code list was not checked, so
 * that is a match of totals, not a published equivalence. The home beauty
 * device line is kept OUT of the basket: adding a device code would make our
 * "cosmetics" a number nobody else publishes.
 *
 * THE BUCKETS follow customs classification rulings (the Korea Customs Service
 * classification office, 관세평가분류원, on unipass.customs.go.kr; ~45 rulings
 * re-read on 2026-09-28). The finding that decides the shape:
 * 3304999000 — titled only "기타" (other) — is the FUNCTIONAL line. Every
 * sunscreen (all SPF is 기능성 in Korea), SPF cushions/BB/CC, whitening or
 * anti-wrinkle skincare, functional hydrogel masks and eye patches are ruled
 * there, and so are injectables (HA fillers, PLLA, PN boosters). The same
 * product without a functional claim goes to 3304991000. So 3304999000 is
 * never labelled "Other" — KITA uses "기타 화장품" for HS 3307, and calling
 * the functional line "other" would file the faster-growing of the two
 * skincare lines (2025, in KCII's export table) under miscellany. Exporters
 * declare their own codes, so each bucket is what was DECLARED under its
 * lines, not a product audit.
 *
 * NOTHING HERE IS A NUMBER. Values live in the store, never in the repo — KCII
 * forbids redistribution of its tables, and the basket's code list is all that
 * was taken from it.
 */

export type BucketKey = "skincare" | "functional" | "makeup" | "sheet_masks" | "other";
export type BasisKey = "all" | "hs3304" | "mfds";

export interface HsLine {
  hs10: string;
  /** The customs title as KCS writes it — for the tooltip, for traceability. */
  titleKo: string;
  titleEn: string;
  /**
   * First month the line exists. Omitted = before any history we read. A
   * bucket made only of lines that do not exist yet has no value for that
   * month (not a zero), and a line that does not exist is not "unread".
   * The planner never asks for a line before its `since` and the writer never
   * banks a zero for it, so a missing `since` on a late line would bank every
   * earlier month as a false zero — permanently, the store being append-only.
   */
  since?: Period;
}

/**
 * The board's long-run start: the first month every basis is ONE definition
 * from, so the Exports tab's long-run view, every basis and every
 * destination share one axis.
 *
 * WHY 2002-01. 3401300000 (skin-washing liquids and creams, below) was created
 * on 2002-01-01 at HS2002, carved from part of HS 3402.20 — a subheading outside
 * the basket whose 2001 lines (3402201000/2000/9000: detergents, cleaners,
 * other) held no separable skin-wash line (KCS UNI-PASS yearly HSK tables
 * 2001/2002; WCO 1996→2002 correlation table I). It cannot be bridged, so the
 * All cosmetics and MFDS totals change definition at 2002-01 and nothing is
 * drawn across it: starting the axis there withholds nothing. HS 3304, Skincare,
 * Functional and Makeup do reach back to the API's floor (1995-01), but a
 * second start year per basis would give destinations different spans.
 * Its first export record is Feb 2002 (none in Jan 2002) — a month with no
 * trade, not a gap.
 *
 * Not KCS_API.historyFloor (tradeSource.ts), which is where the API's data
 * begins (1995-01) and only clamps a request.
 */
export const LONG_RUN_FROM: Period = "2002-01";

/**
 * The 33 lines, in HS order, with a dated `since` wherever a line starts after
 * the API's floor (1995-01) — read from KCS's yearly HSK tables and checked
 * against the export data (2026-10-05):
 *  · 3401300000 from 2002-01 (HS2002; its predecessor is outside the basket —
 *    see LONG_RUN_FROM and CODE_SPLITS);
 *  · 3307904000 (sheet masks) from 2019-10, carved out of 3307909000 by
 *    기획재정부고시 제2019-17호 (Ministry of Economy and Finance notice 2019-17,
 *    issued 2019-09-19, in force 2019-10-01; its old/new table shows
 *    3307.90-4000 new and the other 3307.90 lines unchanged). The API's first
 *    month for the line is 2019-10 too.
 * Every other basket line keeps one code from 1995 to today; only titles were
 * reworded (2012, 2013, 2025). Exporters moved to the sheet-mask line over
 * months, not on the day, which is why a bucket holding one side of that split
 * is not compared across it.
 */
export const COSMETICS_LINES: HsLine[] = [
  { hs10: "3303001000", titleKo: "향수", titleEn: "Perfume" },
  { hs10: "3303002000", titleKo: "화장수", titleEn: "Toilet waters" },
  { hs10: "3304101000", titleKo: "립스틱", titleEn: "Lipstick" },
  { hs10: "3304109000", titleKo: "기타 (입술화장용 제품류)", titleEn: "Other lip make-up" },
  { hs10: "3304201000", titleKo: "아이섀도", titleEn: "Eye shadow" },
  { hs10: "3304209000", titleKo: "기타 (눈화장용 제품류)", titleEn: "Other eye make-up" },
  { hs10: "3304301000", titleKo: "네일에나멜", titleEn: "Nail enamel" },
  { hs10: "3304309000", titleKo: "기타 (매니큐어용·페디큐어용 제품류)", titleEn: "Other manicure and pedicure preparations" },
  { hs10: "3304911000", titleKo: "페이스파우다", titleEn: "Face powder" },
  { hs10: "3304919000", titleKo: "기타 (파우더)", titleEn: "Other powders" },
  { hs10: "3304991000", titleKo: "기초화장용 제품류", titleEn: "Skin-care preparations" },
  { hs10: "3304992000", titleKo: "메이크업용 제품류", titleEn: "Make-up preparations" },
  { hs10: "3304993000", titleKo: "어린이용 제품류", titleEn: "Children's preparations" },
  { hs10: "3304999000", titleKo: "기타", titleEn: "Other beauty preparations (functional line: sunscreens, SPF base make-up, whitening and anti-wrinkle skincare, some injectables)" },
  { hs10: "3305100000", titleKo: "샴푸", titleEn: "Shampoo" },
  { hs10: "3305200000", titleKo: "퍼머넌트 웨이빙용이나 스트레이트닝용 제품류", titleEn: "Permanent waving and straightening preparations" },
  { hs10: "3305300000", titleKo: "헤어 래커", titleEn: "Hair lacquers" },
  { hs10: "3305901000", titleKo: "헤어린스", titleEn: "Hair rinse" },
  { hs10: "3305902000", titleKo: "헤어크림", titleEn: "Hair cream" },
  { hs10: "3305909000", titleKo: "기타 (두발용 제품류)", titleEn: "Other hair preparations" },
  { hs10: "3307101000", titleKo: "애프터 셰이빙 로션", titleEn: "After-shave lotion" },
  { hs10: "3307109000", titleKo: "기타 (면도용 제품류)", titleEn: "Other shaving preparations" },
  { hs10: "3307200000", titleKo: "인체용 탈취제와 땀 억제제", titleEn: "Deodorants and antiperspirants" },
  { hs10: "3307301000", titleKo: "가향한 목욕용 염", titleEn: "Perfumed bath salts" },
  { hs10: "3307302000", titleKo: "그 밖의 목욕용 제품류", titleEn: "Other bath preparations" },
  // In force since 1995 (KCS rows from 1995-06; imports in 2002; exports in
  // 1997–2001 and from Dec 2003): 2002 to Nov 2003 has no exports, and no
  // predecessor is missing (tradeLineReport's "no World exports in 2002" is
  // a true zero, checked 2026-10-09).
  { hs10: "3307901000", titleKo: "제모제", titleEn: "Depilatories" },
  { hs10: "3307904000", titleKo: "마스크 팩", titleEn: "Sheet masks", since: "2019-10" },
  { hs10: "3307909000", titleKo: "기타 (3307.90)", titleEn: "Other preparations of 3307.90 (held fabric sheet masks until the 2019 split)" },
  { hs10: "3401111000", titleKo: "약용비누", titleEn: "Medicated soap" },
  { hs10: "3401119000", titleKo: "기타 (화장용 비누)", titleEn: "Other toilet soap" },
  { hs10: "3401191090", titleKo: "기타 (3401.19 비누)", titleEn: "Other soap in bars (3401.19)" },
  { hs10: "3401200000", titleKo: "그 밖의 모양의 비누", titleEn: "Soap in other forms" },
  { hs10: "3401300000", titleKo: "피부세척용 유기계면활성제품과 조제품 (액체나 크림 형태의 소매용)", titleEn: "Skin-washing preparations, liquid or cream, for retail sale", since: LONG_RUN_FROM },
];

/**
 * 가정용 미용기기 — customs' own home beauty device series (LED masks, electric
 * skin massagers, scalp devices, home IPL/RF hair removal, ultrasonic
 * lifting). A SEPARATE PANEL, never inside any cosmetics total: the 33-line
 * basket summed to within ~$1mn of MOTIE's MTI 2273 total for 2025 (MOTIE
 * release 2026-05-06; code list not checked), and a device is not a cosmetic.
 *
 * Deliberately NOT added, though each holds devices: 8509.80-9000 (motorised
 * devices — FOREO-type brushes, motorised RF/EMS/LED, microneedling pens — a
 * mixed code full of kitchen and household appliances), 8516.3x (hair tools),
 * 9019.10 (massagers), 8543.70-9090 (salon devices), 9018.90 (medical). Adding
 * any of them would count blenders and clinic lasers as home beauty.
 *
 * FROM 2007-01. The code was created at HS2007; before it the same title sat
 * under 8543891020 (2000-01 to 2006-12), with every sibling line moving with
 * it. That looks like a one-to-one renumbering, but no KCS 10-digit link table
 * for 2006→2007 was found, so the two are NOT chained: the series starts in
 * 2007. The `since` is load-bearing — without it a backfill would ask for
 * 2002-2006, get empty answers, and bank them as permanent false zeros.
 */
export const DEVICE_LINE: HsLine = {
  hs10: "8543702020",
  titleKo: "미용기기 (가정형)",
  titleEn: "Home beauty devices",
  since: "2007-01",
};

export const DEVICE_PANEL = {
  label: "Home beauty devices",
  tooltip: "HSK 8543702020 미용기기 — LED masks, electric skin massagers, scalp devices, home IPL/RF hair removal, ultrasonic lifting.",
  excluded:
    "Motorised devices are declared under 8509.80 (a mixed code with household appliances) and are not included; hair tools, massagers, salon and medical devices sit in other codes too.",
  notAProxy:
    "Not a proxy for any company's device revenue: that includes domestic sales, devices declared under other codes, and units shipped from outside Korea.",
} as const;

/** Every line the cron reads: the basket plus the device line. */
export const ALL_TRADE_LINES: HsLine[] = [...COSMETICS_LINES, DEVICE_LINE];
export const ALL_TRADE_CODES: string[] = ALL_TRADE_LINES.map((l) => l.hs10);
export const COSMETICS_CODES: string[] = COSMETICS_LINES.map((l) => l.hs10);

const LINE_BY_CODE = new Map(ALL_TRADE_LINES.map((l) => [l.hs10, l]));

export function lineOf(hs10: string): HsLine | undefined {
  return LINE_BY_CODE.get(hs10);
}

/** Does the line exist in `period`? */
export function lineExists(hs10: string, period: Period): boolean {
  const since = LINE_BY_CODE.get(hs10)?.since;
  return !since || period >= since;
}

/**
 * A code that was carved out of another. A bucket holding exactly ONE side of
 * a split changes definition at the split month, so its YoY across the split
 * compares two different baskets and is withheld; a bucket holding both sides
 * (or neither) is unaffected.
 *
 * `from` may name goods OUTSIDE the basket ("ex3402.20 …", part of a code that
 * is not one of ours): no bucket ever holds it, so every bucket holding `to`
 * breaks at the split, which is the truth — the goods were not counted before.
 */
export interface CodeSplit {
  period: Period;
  from: string;
  to: string;
  note: string;
  /**
   * What moved to the new line, in words ("fabric sheet masks"): the long run
   * says a series holding `from` "also held" them until the split, where it
   * leaves a growth rate empty whose two years both fall before it.
   */
  goods: string;
  /**
   * The first complete calendar year after exporters had finished moving to
   * the new line — declared only where the move took years, not days. The
   * long run (tradeLongRun.ts) draws a series that holds ONE side of the split
   * — a share of World, a growth rate — from this year, so a reclassification
   * is never drawn as a change in the market. Omitted: the first complete
   * year after `period`.
   */
  settledYear?: number;
}

export const CODE_SPLITS: CodeSplit[] = [
  {
    period: "2002-01",
    from: "ex3402.20 (outside the basket)",
    to: "3401300000",
    note: "Skin-washing liquids and creams got their own line (3401300000) at HS2002, from part of subheading 3402.20, outside the basket; before 2002 they were not counted.",
    goods: "skin-washing liquids and creams",
  },
  {
    period: "2019-10",
    from: "3307909000",
    to: "3307904000",
    note: "Fabric sheet masks got their own line (3307904000) in Oct 2019 (Ministry of Economy and Finance notice 2019-17, in force 1 Oct 2019); before that they sat inside 3307909000.",
    goods: "fabric sheet masks",
    // Exporters moved over two years, not on the day: the new line's share of
    // the two lines (World) was about a fifth in Oct 2019, a half by Dec 2019
    // and 70–82% in Oct–Dec 2021 (the long-run payload computes these from
    // the cells — facts.maskShare — and the view's Method prints them). 2022
    // is the first complete year after the move settled.
    settledYear: 2022,
  },
];

export interface Bucket {
  key: BucketKey;
  label: string;
  /** What the bucket holds, in words — the tooltip. */
  tooltip: string;
  codes: string[];
}

export interface Basis {
  key: BasisKey;
  label: string;
  note: string;
  /** True when the mapping is our inference, not a published definition. */
  inferred: boolean;
  buckets: Bucket[];
}

const MAKEUP = [
  "3304101000", "3304109000", "3304201000", "3304209000", "3304301000",
  "3304309000", "3304911000", "3304919000", "3304992000",
];

const OTHER_ALL = [
  "3303001000", "3303002000",
  "3305100000", "3305200000", "3305300000", "3305901000", "3305902000", "3305909000",
  "3307101000", "3307109000", "3307200000", "3307301000", "3307302000", "3307901000", "3307909000",
  "3401111000", "3401119000", "3401191090", "3401200000", "3401300000",
];

const SKINCARE: Bucket = {
  key: "skincare",
  label: "Skincare",
  tooltip: "3304991000 기초화장용 제품류 + 3304993000 어린이용 제품류 — skincare declared without a functional (MFDS 기능성) claim.",
  codes: ["3304991000", "3304993000"],
};

const FUNCTIONAL: Bucket = {
  key: "functional",
  label: "Functional & sun care",
  tooltip:
    "3304999000 (titled 기타). Per customs rulings: sunscreens, SPF cushions/BB/CC, whitening or anti-wrinkle skincare, functional hydrogel masks and eye patches — and some injectables (HA fillers, PLLA, PN boosters). " +
    "It is the leftover ‘other’ line of 3304.99 and exporters declare the code themselves, so it also holds whatever else is declared there, and a functional product declared as plain skincare sits in Skincare.",
  codes: ["3304999000"],
};

const MAKEUP_BUCKET: Bucket = {
  key: "makeup",
  label: "Makeup",
  tooltip: "3304.10 lip, 3304.20 eye, 3304.30 nail, 3304.91 face and other powders (baby powder, 3304912000, is not in the basket) and 3304992000 메이크업용 제품류.",
  codes: MAKEUP,
};

export const BASES: Record<BasisKey, Basis> = {
  all: {
    key: "all",
    label: "All cosmetics",
    note:
      "The 33-line export basket of the Korea Cosmetic Industry Institute (KCII). In 2025 these codes summed to within about $1mn of the cosmetics export item of Korea's trade ministry, MOTIE (MTI 2273, the ministry's own product code). That is our inference from the totals, not a checked code list. MOTIE's day-1 monthly figure is preliminary, so a month here may not tie to it exactly.",
    inferred: false,
    buckets: [
      SKINCARE,
      FUNCTIONAL,
      MAKEUP_BUCKET,
      {
        key: "sheet_masks",
        label: "Sheet masks",
        tooltip:
          "3307904000 마스크 팩 — fabric (nonwoven) sheet masks only; hydrogel and wash-off masks are 3304.99. A line of its own from Oct 2019 (Ministry of Economy and Finance notice 2019-17, 기획재정부고시 제2019-17호, in force 1 Oct 2019); before that they sat inside 3307909000.",
        codes: ["3307904000"],
      },
      {
        key: "other",
        label: "Other cosmetics",
        tooltip:
          "Perfume (3303), hair (3305), shaving, deodorant, bath, depilatory and other 3307.90 preparations (room fragrances and contact-lens solutions are not in the basket), and soap and skin cleansers (3401).",
        codes: OTHER_ALL,
      },
    ],
  },
  hs3304: {
    key: "hs3304",
    label: "HS 3304",
    note:
      "The basket's HS heading 3304 lines only: beauty, make-up and skin-care preparations, including sunscreens and nail products (baby powder, 3304912000, is not in the basket). Perfume, hair, sheet masks and other 3307 lines, and soap and skin washes such as foam cleansers (3401) are left out.",
    inferred: false,
    buckets: [SKINCARE, FUNCTIONAL, MAKEUP_BUCKET],
  },
  mfds: {
    key: "mfds",
    label: "MFDS basis",
    note:
      "Skincare as the Ministry of Food and Drug Safety groups it: plain and functional skincare, sheet masks, and the residual 3307.90 line (3307909000, ‘other’, which also holds cosmetic wipes and other preparations not elsewhere specified). Our inference from the published totals (it matched MFDS's 2025 skincare figure to within $6k); MFDS does not publish its code list.",
    inferred: true,
    buckets: [
      {
        key: "skincare",
        label: "Skincare (MFDS)",
        tooltip: "3304991000 + 3304999000 + 3307904000 + 3307909000 — inferred mapping, not published by MFDS.",
        codes: ["3304991000", "3304999000", "3307904000", "3307909000"],
      },
      MAKEUP_BUCKET,
      {
        // Not All cosmetics' Other cosmetics: without 3307909000 (in Skincare
        // (MFDS) here) and with children's preparations — named apart, like
        // Skincare (MFDS), so one label never names two groupings.
        key: "other",
        label: "Other cosmetics (MFDS)",
        tooltip: "Everything else in the 33-line basket, including children's preparations (3304993000).",
        codes: [
          "3304993000",
          ...OTHER_ALL.filter((c) => c !== "3307909000"),
        ],
      },
    ],
  },
};

export const BASIS_KEYS: BasisKey[] = ["all", "hs3304", "mfds"];

/**
 * A line's name in a note: its All cosmetics bucket's label when the line is
 * that bucket on its own ("Functional & sun care"), otherwise its English
 * customs title without the parenthesis ("Shampoo").
 */
export function lineName(hs10: string): string {
  const alone = BASES.all.buckets.find((b) => b.codes.length === 1 && b.codes[0] === hs10);
  if (alone) return alone.label;
  return (lineOf(hs10)?.titleEn ?? hs10).replace(/\s*\(.*$/, "");
}

/** Every code a basis counts, across its buckets. */
export function basisCodes(basis: BasisKey): string[] {
  return BASES[basis].buckets.flatMap((b) => b.codes);
}

/**
 * The first month a comparison's earlier window may start in, for a series
 * that changes definition at `at`: January of the split's settledYear where
 * exporters took years to move — "2022-01" for the Oct 2019 sheet-mask line —
 * otherwise `at` itself (a membership change, the 2002 skin-wash line). The
 * Monthly fold (trade.ts `compare`) withholds a change whose earlier window
 * starts before it and whose window reaches `at`, the rule the long run reads
 * by the year (tradeLongRun.settledYearOf): a reclassification exporters were
 * still moving to is never read as a change in the market.
 */
export function settledFrom(at: Period): Period {
  const year = CODE_SPLITS.find((x) => x.period === at)?.settledYear;
  const from = year != null ? `${year}-01` : at;
  return from > at ? from : at;
}

/**
 * Periods at which `codes` changes definition: a split where the set holds
 * exactly one side. A comparison that spans one of these is not like-for-like.
 */
export function definitionBreaks(codes: string[]): CodeSplit[] {
  const set = new Set(codes);
  return CODE_SPLITS.filter((s) => set.has(s.from) !== set.has(s.to));
}

/**
 * The definition breaks of `codes` strictly after `from` — the ones that cut
 * through a series drawn from `from`. A break AT `from` is the axis start, not
 * a break inside it.
 */
export function breaksAfter(codes: string[], from: Period): Period[] {
  return [...new Set(definitionBreaks(codes).map((s) => s.period))].filter((p) => p > from).sort();
}
