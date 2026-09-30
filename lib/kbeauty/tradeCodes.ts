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
   */
  since?: Period;
}

/**
 * The 33 lines, in HS order. `since` is declared only for the one known split:
 * 3307904000 (sheet masks) was carved out of 3307909000 in 2019 — believed
 * 2019-10, bracketed by customs rulings of 2019-04-18 (a nonwoven mask still
 * ruled to 3307.90-9000) and 2019-10-29 (the first to 3307.90-4000). A ruling
 * date proves the line existed by then, not that it started then; key-day
 * checklist 8 (tradeSource.ts) confirms the month from the first banked month,
 * and `since` stays "2019-10" until then. Whether
 * other lines were created or renumbered at the HS 2017 / HS 2022 revisions is
 * UNVERIFIED until a key exists — the backfill prints each line's first banked
 * month so any late `since` can be declared here (key-day checklist,
 * tradeSource.ts).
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
  { hs10: "3307901000", titleKo: "제모제", titleEn: "Depilatories" },
  { hs10: "3307904000", titleKo: "마스크 팩", titleEn: "Sheet masks", since: "2019-10" },
  { hs10: "3307909000", titleKo: "기타 (3307.90)", titleEn: "Other preparations of 3307.90 (held fabric sheet masks until the 2019 split)" },
  { hs10: "3401111000", titleKo: "약용비누", titleEn: "Medicated soap" },
  { hs10: "3401119000", titleKo: "기타 (화장용 비누)", titleEn: "Other toilet soap" },
  { hs10: "3401191090", titleKo: "기타 (3401.19 비누)", titleEn: "Other soap in bars (3401.19)" },
  { hs10: "3401200000", titleKo: "그 밖의 모양의 비누", titleEn: "Soap in other forms" },
  { hs10: "3401300000", titleKo: "피부세척용 유기계면활성제품과 조제품 (액체나 크림 형태의 소매용)", titleEn: "Skin-washing preparations, liquid or cream, for retail sale" },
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
 */
export const DEVICE_LINE: HsLine = {
  hs10: "8543702020",
  titleKo: "미용기기 (가정형)",
  titleEn: "Home beauty devices",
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
 */
export interface CodeSplit {
  period: Period;
  from: string;
  to: string;
  note: string;
}

export const CODE_SPLITS: CodeSplit[] = [
  {
    period: "2019-10",
    from: "3307909000",
    to: "3307904000",
    note: "Fabric sheet masks got their own line (3307904000) in late 2019 (first customs ruling to it: Oct 2019); before that they sat inside 3307909000.",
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
      "KCII's 33-line export basket. In 2025 these codes summed to within about $1mn of MOTIE's cosmetics item (MTI 2273). That is our inference from the totals, not a checked code list. MOTIE's day-1 monthly figure is preliminary, so a month here may not tie to it exactly.",
    inferred: false,
    buckets: [
      SKINCARE,
      FUNCTIONAL,
      MAKEUP_BUCKET,
      {
        key: "sheet_masks",
        label: "Sheet masks",
        tooltip: "3307904000 마스크 팩 — fabric (nonwoven) sheet masks only; hydrogel and wash-off masks are 3304.99. The line exists from late 2019 (first customs ruling to it: Oct 2019; the exact start month is confirmed from the data once the feed is connected).",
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
      "The basket's HS heading 3304 lines only: beauty, make-up and skin-care preparations, including sunscreens and nail products (baby powder, 3304912000, is not in the basket). Perfume, hair, sheet masks and other 3307 lines, and soap are left out.",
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
        key: "other",
        label: "Other cosmetics",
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

/** Every code a basis counts, across its buckets. */
export function basisCodes(basis: BasisKey): string[] {
  return BASES[basis].buckets.flatMap((b) => b.codes);
}

/**
 * Periods at which `codes` changes definition: a split where the set holds
 * exactly one side. A comparison that spans one of these is not like-for-like.
 */
export function definitionBreaks(codes: string[]): CodeSplit[] {
  const set = new Set(codes);
  return CODE_SPLITS.filter((s) => set.has(s.from) !== set.has(s.to));
}
