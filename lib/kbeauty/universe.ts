import type { Company } from "./types";

/**
 * K-beauty coverage universe — DATA.
 *
 * Company-centric: every notable K-beauty brand grouped under the entity that
 * owns it, listed and private alike. This is the join key that turns an Amazon
 * Top-100 ladder into "APR holds 3 slots" — the whole point of the shelf work.
 *
 * CONFIDENCE IS LOAD-BEARING:
 *   verified   — primary filing / company-operated source, adversarially checked
 *   likely     — multiple independent secondaries agree, no primary read
 *   uncertain  — thin or conflicting evidence
 *   unresolved — genuinely not established; the UI says so, never guesses
 *
 * FIVE STANDING TRAPS this file encodes (each cost a real correction):
 *  · OPCO vs HOLDCO — Innisfree/Etude/espoir/Amos/Osulloc are held DIRECTLY by
 *    Amorepacific Holdings (002790). A 090430 holder gets ZERO of them. Vendor
 *    profiles routinely get this wrong.
 *  · CONSOLIDATION vs ECONOMICS — Craver consolidates into Goodai (100% of
 *    SKIN1004 revenue) while Goodai's look-through economic interest is ~45%
 *    (44.8% on issued shares, 45.9% on common). COUNT THE LEVELS BEFORE
 *    MULTIPLYING: this read ~52% until a Japanese holdco was found sitting in
 *    the middle of the chain. The arithmetic was never wrong; the chain was.
 *  · SHARE BASIS — one holding is several percentages. Issued vs voting vs
 *    common-ex-treasury differ by whole points: Aphrodite's 44.48% of Hugel's
 *    issued shares is ~50.5% of the shares that vote (on the share count after
 *    the July 2026 CB conversion, before the treasury-share plan approved on
 *    2026-08-21 runs; ~48.5% once it has); Holdings' 38.1% of
 *    Amorepacific's common is ~34.4% of its profit once the preferred class
 *    is counted. Every stake below says which basis it is on.
 *  · CONSOLIDATION DATES are modelling landmines — TIRTIR contributed ZERO to
 *    Goodai FY2024 (equity method until Mar 2025); COSRX is an 8-month FY2024
 *    stub. Any YoY spanning those dates is inorganic.
 *  · ODM LINKS ARE NOT OWNERSHIP — they capture manufacturing margin, are
 *    almost never exclusive, and must never be presented as a parent.
 */

/** Last full review of this map. Rendered in the panel header. */
export const UNIVERSE_REVIEWED_ON = "2026-09-20";

/**
 * The October pass, which was not a full review: the 39 rows due by Oct 31
 * were re-read against primary sources (filings and audits on DART/KIND,
 * KIPRIS, company-operated sites), and 4 more rows were corrected on specific
 * facts from primary filings. The other rows were not re-read, so the
 * header says both dates rather than moving the full-review date forward.
 */
export const UNIVERSE_REVERIFIED = { on: "2026-09-30", reread: 39, spotChecked: 4 } as const;

/**
 * Changes to the map after the October pass that were not part of its re-reads, oldest
 * first — the Search header's "last change" is the newest, and the DART entry's
 * cadence lists each, its date first ("on 2026-10-07, added brand rights by …"). The header stopped at 2026-09-30 while the 7 Oct rules
 * (and the Reference sentences built from them) were already on the board.
 *
 * Each is dated by the day it reached main (main deploys on merge), not by its
 * branch commits: the 13 Oct cut and the 16 Oct rewording reach the board
 * together, in one merge, so they are one change. Whoever merges this on a
 * later day moves that date to the merge day.
 *
 * A later re-read of one row is listed too when it changes what the row says:
 * left out, the header's "last change" would predate a sentence on the board.
 */
export const UNIVERSE_CHANGES: readonly { on: string; what: string }[] = [
  // Merged to main in 874fb6e (2026-10-07).
  { on: "2026-10-07", what: "added brand rights by territory (LG H&H's Physiogel) and, by rule, brand names the board never matches" },
  // ready/kbeauty-audit-cr. Boosters' label was 'minor' from its first entry in the map (4996471): "back to unassessed"
  // said it had been unassessed before.
  {
    on: "2026-10-16",
    what: "cut the channel and brand notes to the reason for each, with no shelf fact written by hand, reworded Vitzrosys's PFD stake note, and changed Boosters' (EQQUALBERRY) channel label from 'minor' to unassessed",
  },
  // ready/kbeauty-silicon2-oct: the 2026-10-01 EGM result (DART 20261001900444). Dated for a merge on 2026-10-20;
  // whoever merges it on a later day moves this date, and the one reference.test.ts pins, to the merge day.
  {
    on: "2026-10-20",
    what: "changed Silicon2's note to say the two CVC Capital Partners executives nominated for the 2026-10-01 EGM were elected non-executive directors",
  },
  // ready/kbeauty-amazon-alignment. Dated for a merge on 2026-10-22; whoever merges it on a later day moves this date,
  // and the two reference.test.ts pins (the entry and the dates list), to the merge day.
  {
    on: "2026-10-22",
    what: "added BIOHEAL BOH's Japanese name (バイオヒールボ), by which its Amazon.co.jp listing is titled (it names the brand in Latin only as 'BOH', three letters too common elsewhere to be a key), and reworded CJ Olive Young's note, which said the Amazon shelf cannot see it, and the notes of Amorepacific, Amorepacific Holdings, LG H&H, Hugel, Dongkook Pharmaceutical, PFD and six ODMs, so that no Amazon slot reads as demand, sales or revenue",
  },
  // ready/kbeauty-universe-nov: the November review (notes/kbeauty-work univ-review/{A,B,C}.md, applied
  // 2026-11-21 with the Q3 2026 quarterly reports, which every listed Korean row filed by 2026-11-16).
  // Dated for a merge on 2026-11-21; whoever merges it on a later day moves this date, and the
  // reference.test.ts pins, to the merge day.
  {
    on: "2026-11-21",
    what:
      "changed the rows that the Q3 2026 quarterly reports, audits and filings since the October pass move: It's Hanbul's NeoPharm stake to 43.16% of the shares outside treasury, " +
      "Hugel's share count after the 2026-11-11 cancellation (Aphrodite 45.57% of issued), LG H&H's purchase of the last 25% of hince's owner Viva Wave (100% from 2026-11-10), " +
      "the failed Marubeni tender for iFamily SC, VT's cancellation of its treasury shares, Goodai Global's KOSPI preliminary listing review (filed 2026-11-13), " +
      "Wonik's CMS Lab stake (90.47%), Vitzrosys's PFD stake (18.91%, carried at fair value, not equity-accounted), CJ Corp's Olive Young stake on both share bases " +
      "and Cosmax BTI's history, added APR's KRX unfaithful-disclosure designation (2026-11-12), Beauty Selection's controlling shareholder, " +
      "PFD's FY2025 audited figures (the ₩27.3bn revenue it showed is FY2023's), the deferral of Craver Holdings' Tokyo listing (press), " +
      "and LG H&H's preferred-bidder status for Haitai htb, added audited figures to Boosters and Hi Nature, raised the confidence of " +
      "Pharma Research, It's Hanbul, Outin Futures, Aekyung, Wonik, Kolmar Holdings, CJ Corp and Beauty Selection on the filings read, " +
      "removed Vitzrosys's Mizon distribution rights, which no filing states, and moved MEDITHERAPY, Dr.Melaxin and LAKA from 'parent not established' to the companies that sell them",
  },
];

export const KBEAUTY_COMPANIES: Company[] = [
  // ═══ LISTED BRAND OWNERS ═════════════════════════════════════════════════
  {
    id: "apr",
    nameKo: "주식회사 에이피알",
    nameEn: "APR Corp",
    ticker: "278470.KS",
    listed: true,
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    // H1 2026 반기보고서 (DART, filed 2026-08-14) — listing date, brand table,
    // largest holder. Re-read 2026-09-29 and again 2026-09-30 (KRX KIND copy,
    // acptno 20260814001945) with the split, merger and brand-site filings
    // named in the notes below.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002503",
    // "Pre-Q4-2024" was imprecise: the halt began 2024-10-18, so early-October
    // prices are pre-split too. The dates below are the split filing's own.
    revenueNote:
      "KOSPI since IPO 2024-02-27; never KOSDAQ. medicube is an in-house brand line — no separate " +
      "entity, no stake, no consolidation date (every brand site's seller of record is APR (주식회사 에이피알), " +
      "BRN 220-88-89441). 5:1 split (par ₩500 → ₩100): new shares effective 2024-10-22, trading halted " +
      "2024-10-18 → 10-30, relisted 2024-10-31 — so per-share figures before 2024-10-31 are on the old 5x " +
      "basis. H1 2026 revenue ₩1,360.9bn, 90.5% exported (FY2025 ₩1,527.3bn). APR is absorbing its 100% " +
      "device-making subsidiary APR Factory ((주)에이피알팩토리; small-scale merger, merger date 2026-12-31, no new " +
      "shares) — no brand or consolidation change. KRX designated APR an unfaithful-disclosure company " +
      "(불성실공시법인) on 2026-11-12 for failing to make the fair disclosure of its Q3 2026 preliminary results " +
      "(공정공시 불이행): a ₩8mn fine, 0 " +
      "penalty points, no listing-eligibility review (KRX notice, 2026-11-11). Corporate site apr-in.com — " +
      "aprbeauty.com is an UNRELATED Toronto firm.",
    // The APR Factory merger registration (2027-01-06) — the next structural checkpoint.
    reviewBy: "2027-01-15",
    channelMateriality: "material",
    channelNote:
      "Most of its revenue is exports, and Amazon is one of the shelves it sells on abroad.",
    brands: [
      { brand: "medicube", brandJa: "メディキューブ", brandKo: "메디큐브", aliases: ["medicube AGE-R", "AGE-R", "에이지알"], confidence: "verified" },
      { brand: "APRILSKIN", brandJa: "エイプリルスキン", brandKo: "에이프릴스킨", confidence: "verified" },
      {
        brand: "forment",
        // 포맨트, not 포멘트. The misspelling was a LIVE matcher key that could
        // never fire: the DART H1 2026 report and apr-in.com both write 포맨트,
        // KIPRIS reg. 40-1343763 is 포맨트 (held by 주식회사 에이피알), and the
        // one 포멘트 application (40-2017-0049827) was abandoned.
        brandKo: "포맨트",
        confidence: "verified",
      },
      {
        brand: "glam.D",
        brandKo: "글램디",
        // BOTH trade-name forms, because the matcher cannot find the old key
        // inside the new name. `attributeTitle` pads each needle with spaces,
        // and one Hangul syllable running into the next is not a word
        // boundary — so 글램디 never fires inside the one-token 글램디바이오 the
        // filings now use. Both strings are brand-unique, and neither added a
        // single attribution over the 1,465 banked titles (checked 2026-09-29).
        aliases: ["GLAM.D Bio", "글램디바이오"],
        confidence: "verified",
        note:
          "Inner-beauty supplements (enzymes, shakes), not cosmetics. The H1 2026 half-year report writes " +
          "the line GLAM.D Bio closed up (글램디바이오) and apr-in.com writes it spaced (글램디 바이오); the " +
          "store is glamd.co.kr, run by APR (주식회사 에이피알).",
      },
      {
        // RENAMED from NERDY (널디) on 2025-08-19, so the canonical name follows
        // the company. The new three-letter Latin name is REAL but denied to the
        // matcher: a bare acronym is the short generic key the matcher rules
        // warn about, and an apparel line never reaches a beauty ladder, so the
        // key could only ever mis-attribute. The old names stay as keys (the
        // DART H1 2026 report still prints 널디), so matching is unchanged.
        brand: "NDY",
        brandKo: "엔디와이",
        aliases: ["NERDY", "널디"],
        neverMatch: ["NDY"],
        confidence: "verified",
        note:
          "Rename announced 2025-08-19 (press). KIPRIS: NDY classes 18/25, reg. 40-2475283 (filed " +
          "2025-06-04), held by APR (주식회사 에이피알). APR's own brand page and the ndy-official.com store " +
          "(seller APR, BRN 220-88-89441) now use NDY, while the DART H1 2026 report still labels it NERDY " +
          "(널디). Streetwear, not beauty: it sits in APR's Other (기타) segment with Photogray (1.1% of H1 " +
          "2026 revenue).",
      },
      { brand: "Photogray", brandKo: "포토그레이", confidence: "verified" },
    ],
  },
  {
    id: "dalba-global",
    nameKo: "주식회사 달바글로벌",
    nameEn: "d'Alba Global",
    ticker: "483650.KS",
    listed: true,
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    // H1 2026 반기보고서 — brands, listing date, rename and shareholder table.
    // Replaced a vendor page (FnGuide) with the primary filing.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001262",
    // THE FOUNDER LINE WAS WRONG ON FOUR COUNTS, and the shape is worth
    // knowing: a 5%-rule report is filed by a GROUP. The "~39.2% → ~28.9%"
    // this row once carried as the founder's stake was a joint holding of the
    // founder, two executives and the pre-IPO VC funds (39.17% in Jul 2025);
    // the selling was the funds'; the 2026-05-22 drop was a change of reporting
    // basis, not a sale; and the founder's own stake ROSE (15.47% → ~18.2%) on
    // a call-option purchase before his one pre-announced tax sale. Read a 5%
    // report's member table before quoting its headline figure.
    revenueNote:
      "KOSPI listed 2025-05-22. Renamed from 비모뉴먼트 (B-MONUMENT Co., Ltd., written BMONUMENT Co., Ltd. from " +
      "2024-03-29) on 2024-07-17 — screen on 483650, not the " +
      "name. FY2025 revenue ₩519.7bn, OP ₩101.5bn, exports 62.7% of sales (FY2024 ₩309.1bn / ₩59.8bn / " +
      "45.6%). The founder-CEO (반성연) has been the largest shareholder since 2024-08-19 (VC fund KTBN No.13, 13호, " +
      "before). He holds 17.62% alone (2,201,134 sh, 5% report 2026-08-26; 18.24% at 2026-06-30) and " +
      "20.56% with two executives — UP from 15.47% in Jul 2025 after buying 325,000 shares by call option " +
      "in Nov 2025. The '~39% → ~29%' once quoted here was the REPORTING GROUP (founder, executives and " +
      "pre-IPO VC joint holders: KTBN No.13 and No.16 (13/16호), Korea Omega (코리아오메가) funds, a d'Alba " +
      "new-technology investment partnership (달바신기술사업투자조합제1호), a DSC " +
      "fund), and the fall was the VC holders selling on-market. On 2026-05-22 the joint-holding " +
      "obligation lapsed and 10 holders left the group (27.07% → 20.80%: a basis change, not a sale), so " +
      "further fund sales no longer show in the founder's filings. The founder's only sale was a " +
      "76,616-share block on 2026-07-28 (~₩19.2bn), which his 2026-06-26 trading-plan filing " +
      "(거래계획보고서) says funds the ₩17.9bn income tax on that call-option exercise. VC-exit overhang, " +
      "not a change of control. Bought 33.61% of private cosmetics/soap maker KUOCA (㈜쿠오카스킨) for " +
      "₩9.6bn (₩7.9bn of new RCPS + ₩1.7bn of existing common, acquired 2026-07-31 per the 2026-07-29 " +
      "acquisition-decision filing, 타법인주식및출자증권취득결정, and the H1 2026 subsequent-events note), with " +
      "a d'Alba call option after 3 years and put options for the sellers, founder and fund against " +
      "d'Alba. Accounting classification not yet " +
      "disclosed; a minority stake, not mapped.",
    reviewBy: "2027-06-30",
    channelMateriality: "material",
    channelNote:
      "Most of its sales are exports, and Amazon is one of the shelves it sells on abroad.",
    brands: [
      { brand: "d'Alba", brandJa: "ダルバ", brandKo: "달바", aliases: ["dalba", "d'alba Piedmont"], confidence: "verified" },
      {
        brand: "d'Alba Signature",
        // The company's own Korean form, and a registered class-03 mark. It is
        // longer than the parent brand's 달바, so a title carrying the full
        // name now lands on this line rather than on d'Alba — the same company
        // either way, so no ticker moves.
        brandKo: "달바 시그니처",
        confidence: "verified",
        note:
          "Launched 2024-09. The filings use the name two ways: the home-beauty-device brand (Allthera " +
          "Double Shot; device sales 0.8% of H1 2026 revenue) AND a higher-priced d'Alba line whose " +
          "skincare SKUs carry a 'Signature' ingredient set — so it can name skincare products as well as " +
          "devices. KIPRIS class 03 'd'Alba Signature' in Korean (달바 시그니처), reg. 40-2460293, is held by " +
          "d'Alba Global (주식회사 달바글로벌).",
      },
      {
        brand: "Veganery",
        brandKo: "비거너리",
        confidence: "verified",
        note:
          "Inner-beauty (health functional food) brand; launched 2023-03 per the company history (the sales " +
          "section of the same filings says H2 2022); 0.4% of FY2025 sales, 0.3% of H1 2026. KIPRIS: " +
          "Veganery in classes 03/05/29/32/35 and the Korean form (비거너리) in classes 05/32, all held by " +
          "d'Alba Global (주식회사 달바글로벌).",
      },
    ],
  },
  {
    id: "amorepacific",
    nameKo: "주식회사 아모레퍼시픽",
    nameEn: "Amorepacific Corp",
    ticker: "090430.KS",
    listed: true,
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    // H1 2026 반기보고서 (filed 2026-08-14): COSRX 90.30%, the deferred second
    // tranche, Tata's Natural Alchemy 100%, the segment table. Both reviews
    // read the KRX KIND copy (acptno 20260814001885) while DART refused
    // connections; this DART receipt's title was checked on 2026-09-30.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449",
    // A SEGMENT MOVE, not growth: Illiyoon left Daily Beauty for Cosmetics at
    // the Q3 2025 re-segmentation, the same trap LG H&H's FY2026 re-map sets.
    revenueNote:
      "The OPCO (KOSPI 2006-06-29). Innisfree / Etude / espoir / Amos / Osulloc are NOT here — they " +
      "sit directly under Holdings 002790. Two segments: Cosmetics (89.5% of H1 2026 revenue, includes " +
      "COSRX and Illiyoon) and Hair & Beauty (HB, 10.5%: Ryo, Mise-en-scène, LABO-H, Happy Bath). Hair & " +
      "Beauty replaced the Daily Beauty (DB) segment from Q3 2025 reporting, and Illiyoon moved from DB " +
      "into Cosmetics at the same time (DART H1 2025: DB includes Illiyoon (일리윤); Q3 2025 onward: " +
      "Cosmetics (화장품) includes it). A Cosmetics- or HB-segment YoY spanning mid-2025 needs restated " +
      "comparatives. H1 2026 " +
      "channel mix: domestic 39%, duty-free and cross-border 13%, overseas subsidiaries and export 48%.",
    parent: {
      companyId: "amorepacific-holdings",
      stakePct: 38.1,
      consolidated: true,
      confidence: "verified",
      // 38.1% IS NOT THE PROFIT SHARE. It is Holdings' stake in the COMMON
      // class; profit is shared with the preferred class too, of which Holdings
      // holds far less. Holdings' own non-controlling-interest note does the
      // arithmetic: 65.6% NCI "considering preferred shares", so ~34.4%.
      note:
        "38.1% IS NOT THE PROFIT SHARE: Holdings' share of opco net income is ~34.4%. Its H1 2026 note puts " +
        "non-controlling interest at 65.6% 'considering preferred shares' (and 22,250,869 + 1,511,030 of " +
        "69,050,589 issued shares is 34.41%, per the 2026-09-23 largest-shareholder holdings report, " +
        "최대주주등소유주식변동신고서). 38.1% is its share of COMMON stock ex-treasury (22,250,869 of " +
        "58,375,274, the treasury-adjusted effective stake, 유효지분율, that its H1 2026 equity-investment " +
        "table, 타법인출자 현황, prints as 38.1; 38.04% of issued common); it also holds 14.31% of the " +
        "preferred class, and profit " +
        "is shared across both classes. Holdings reports 100% of this opco's revenue — and of COSRX's — in " +
        "its top line. A view of 002790 that omits this chain silently drops every brand below it.",
    },
    channelMateriality: "minor",
    // "Volume runs through China" had gone stale too: H1 2026 Greater China is
    // a tenth of revenue, below the Americas, while Korea (domestic 39%,
    // duty-free and cross-border 13% — the revenue note) is about half.
    // "Booked in Korea", not "sold in Korea": cross-border sales go to buyers abroad. "Its", not "the
    // group's": on the opco's profile "the group" read as the holdco.
    channelNote:
      "About half of its revenue is booked in Korea (domestic 39%; duty-free and cross-border 13%), through " +
      "channels this shelf cannot see. Amazon is one channel of the business; its slots there are places in Amazon's ranking, not sales.",
    reviewBy: "2027-06-30",
    brands: [
      { brand: "Laneige", brandJa: "ラネージュ", brandKo: "라네즈", confidence: "verified", note: "Cosmetics division" },
      {
        brand: "Illiyoon", brandJa: "イリユン", brandKo: "일리윤", confidence: "verified",
        note:
          "Low-irritation derma moisturising brand. Reported in the COSMETICS segment since Q3 2025 (DART " +
          "Q3 2025 quarterly report (분기보고서) onward; 1Q26 IR segment definition). Through H1 2025 it sat in " +
          "the Daily Beauty " +
          "division, so its move inflates Cosmetics YoY across mid-2025.",
      },
      { brand: "Sulwhasoo", brandJa: "ソルファス", brandKo: "설화수", confidence: "verified" },
      { brand: "Hera", brandKo: "헤라", confidence: "verified" },
      { brand: "IOPE", brandJa: "アイオペ", brandKo: "아이오페", confidence: "verified" },
      { brand: "Mamonde", brandKo: "마몽드", confidence: "verified" },
      { brand: "AESTURA", brandKo: "에스트라", confidence: "verified" },
      { brand: "Primera", brandKo: "프리메라", confidence: "verified" },
      { brand: "Hanyul", brandKo: "한율", confidence: "verified" },
      { brand: "LABO-H", brandKo: "라보에이치", confidence: "verified", note: "Hair & Beauty segment (scalp care)." },
      { brand: "Ryo", brandKo: "려", confidence: "verified" },
      {
        brand: "Mise-en-scène",
        brandKo: "미쟝센",
        // Amazon writes it ASCII. Diacritics are now folded rather than
        // deleted, so the accented form matches too — these are registered
        // because the hyphen placement also varies listing to listing.
        aliases: ["Mise en Scene", "Mise-en-scene"],
        confidence: "verified",
      },
      {
        brand: "Happy Bath", brandKo: "해피바스",
        // An ordinary English phrase that bath-product copy writes ("for a
        // happy bath time"), and the root Beauty ladder carries bath products.
        // The Beyond/Real Barrier rule: the Latin name is real and denied, the
        // Hangul name stays a key. It had no attribution in 74 banked days.
        neverMatch: ["Happy Bath"],
        confidence: "verified",
      },
      {
        brand: "Tata Harper", confidence: "verified",
        note:
          "US acquisition, 100% — Tata's Natural Alchemy, LLC via AMOREPACIFIC US Investment, Inc. " +
          "(reverse triangular merger completed 2022-10-27); still in the H1 2026 consolidation scope.",
      },
      // TWO COSRX ERAS, because the stake CHANGED and eras are never edited.
      // Rewriting the first era's 90.2 to 90.3 in place would re-date the
      // 2025-04-30 option-share purchase back to May 2024 and make every banked
      // day in between read a level that was not true then. The boundary uses
      // the row's own convention: the 2024-04-30 control date maps to `from`
      // 2024-05-01, so the 2025-04-30 purchase maps to 2025-05-01.
      {
        brand: "COSRX", brandJa: "コスアールエックス",
        brandKo: "코스알엑스",
        stakePct: 90.2,
        consolidated: true,
        from: "2024-05-01",
        to: "2025-05-01",
        confidence: "verified",
        note:
          "90.2% (441,500 sh, voting basis) at 2024-12-31 (39.38% → 90.2%; control 2024-04-30). Do NOT use " +
          "the press 93.2% — that is gross SPA basis. FY2024 is an 8-MONTH STUB (₩389.4bn consolidated) vs " +
          "COSRX full-year ₩589.8bn, so any YoY spanning Q2 2024 is inorganic.",
      },
      {
        brand: "COSRX", brandJa: "コスアールエックス",
        brandKo: "코스알엑스",
        stakePct: 90.3,
        consolidated: true,
        from: "2025-05-01",
        confidence: "verified",
        // The COSRX 감사보고서 register (issued/treasury share counts, an 86.8%
        // issued-basis figure and FY2025 OP) is deliberately NOT carried: it
        // could not be reproduced from a primary source while DART refused
        // connections, and KIND does not host an unlisted company's audit
        // report. Everything below is from AP's own filings.
        note:
          "90.30% at 2025-12-31 and 2026-06-30 (AP consolidated notes): +5,500 option-exercise shares " +
          "bought 2025-04-30 for ₩16.9bn → 447,000 sh. The remaining holder's 48,000 sh (~9.7% of shares " +
          "outstanding) are the deferred second tranche, now due by 2030-04-30; either side may bring it " +
          "forward on one month's notice. ₩157.3bn is carried as other payables. Do NOT use the press " +
          "93.2%. COSRX FY2025 revenue ₩456.2bn (Amorepacific FY2025 annual report, 사업보고서, filed " +
          "2026-03-18, note 1.3 subsidiary summary) vs ₩589.8bn full-year FY2024.",
      },
    ],
  },
  {
    id: "amorepacific-holdings",
    nameKo: "주식회사 아모레퍼시픽홀딩스",
    nameEn: "Amorepacific Holdings",
    ticker: "002790.KS",
    listed: true,
    tier: "conglomerate",
    confidence: "verified",
    // H1 2026 반기보고서 — XII.3 타법인출자 table and note 24 (NCI), the source
    // of every stake below. Read as the KRX KIND copy (acptno
    // 20260814002020); this DART receipt's title was checked on 2026-09-30.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002574",
    // The profit share leads: it is the correction a reader of this row needs
    // first, and the visible first lines used to stop before reaching it.
    revenueNote:
      "Only ~34.4% of opco net income is attributable to Holdings' owners, not 38.1% (non-controlling " +
      "interest 65.6% including preferred, H1 2026 note 24) — yet 100% of opco (and COSRX) revenue " +
      "appears in its top line, because it holds 38.1% of 090430's common stock (treasury-adjusted; " +
      "38.04% of issued common) plus 14.31% of its preferred, and CONSOLIDATES it. Renamed from " +
      "AMOREPACIFIC Group (아모레퍼시픽그룹) to AMOREPACIFIC Holdings Corp. in March 2025; ticker " +
      "unchanged — key on the number. Holds the five subs below directly — Innisfree 90.4%, the other " +
      "four 100% — plus Osulloc Farm 98.6% and Pacific Tech 100%.",
    reviewBy: "2027-06-30",
    channelMateriality: "minor",
    // Not "indirect": beside the scorecard's DIRECT chip (consolidated) that read as the ticker not carrying the slot.
    // Not "not the holding company's own" either: the scorecard credits Innisfree to 002790.KS as DIRECT, and the
    // presence line under this note says "Its own brands only". The board credits each company with its OWN brands:
    // the opco's are on the opco's row and profile (that line says so), Innisfree and the rest here.
    // The note gives the reason for "minor" first, worded as the judgement it is: with the attribution rule alone beside
    // "shelf minor · a declared judgement" (to 2026-10-22), the counting rule read as the judgement and "minor" had no reason.
    // The reason is the opco's own (its note: about half its revenue is booked in Korea), since the opco is the bulk of the
    // top line Holdings consolidates; the counting rule stays, as a sentence of its own. The opco is named, not its ticker:
    // where the opco's slots count is the presence line's to say ("Its own brands only").
    channelNote:
      "A holding company: most of its revenue is that of Amorepacific Corp, the operating company it consolidates, and " +
      "Amazon is judged a minor channel for that business, about half of whose revenue is booked in Korea. Its own brands " +
      "here, such as Innisfree, sit in subsidiaries it consolidates, so their slots count for\u00a0002790.KS.",
    brands: [
      { brand: "Innisfree", brandJa: "イニスフリー", brandKo: "이니스프리", stakePct: 90.4, consolidated: true, confidence: "verified" },
      {
        // エチュードハウス, not エチュード: the bare form is the everyday loanword for
        // a musical étude, while the compound is the trade name Japanese
        // listings actually carry. Same reasoning as Skinfood — prefer the
        // brand-unique string and accept the miss.
        brand: "Etude", brandJa: "エチュードハウス", brandKo: "에뛰드", aliases: ["Etude House"],
        stakePct: 100, consolidated: true, confidence: "verified",
      },
      { brand: "espoir", brandJa: "エスポア", brandKo: "에스쁘아", stakePct: 100, consolidated: true, confidence: "verified" },
      { brand: "Amos Professional", brandKo: "아모스프로페셔널", stakePct: 100, consolidated: true, confidence: "verified" },
      {
        brand: "Osulloc", brandKo: "오설록", stakePct: 100, consolidated: true, confidence: "verified",
        note:
          "Sold by Osulloc ((주)오설록, 100%); the tea farm, Osulloc Farm (농업회사법인 (주)오설록농장), is a " +
          "separate 98.6% subsidiary.",
      },
    ],
  },
  {
    id: "lg-hnh",
    nameKo: "주식회사 엘지생활건강",
    nameEn: "LG H&H",
    ticker: "051900.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — brand tables, the FY2026 segment reclassification
    // footnote, The Creme Shop and 비바웨이브 stakes. Read as the KRX KIND copy
    // (acptno 20260814001847); this DART receipt's title was checked on
    // 2026-09-30.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002412",
    // THE SEGMENT RE-MAP is the modelling landmine here: Beauty's share jumps
    // in FY2026 partly because brands MOVED into it, not because they grew.
    revenueNote:
      "Three divisions (Beauty / HDB / Refreshment) — cosmetics is only part of the P&L (FY2025: Beauty " +
      "36.9%, HDB 35.2%, Refreshment 27.9%). RE-SEGMENTED from FY2026: Dr.Groot, Euthymol and Physiogel " +
      "moved from HDB to Beauty (Physiogel was under HDB body care in FY2025), so Beauty's 49.1% of H1 2026 " +
      "revenue (₩1.59tn of ₩3.23tn) is partly a re-map — compare the segment only against restated " +
      "comparatives. LG H&H USA sold The Avon Company (US) to Stratford Worldwide, closing 2026-09-01 " +
      "(USD 5.6mn, after converting USD 206mn of intercompany loans to equity), and Avon Canada is to " +
      "follow for USD 1; Avon was never mapped. A reported Torriden review (press 2026-01-27) was " +
      "formally dropped 2026-05-19. In the Haitai htb (해태htb) beverage review, LG H&H has named a " +
      "preferred bidder for its stake (보라티알컨소시움), which it says is not a signed agreement, with no " +
      "price or terms set (rumour reply, 2026-11-18; next re-filing due 2027-05-17); a Coca-Cola Beverage " +
      "sale was denied as groundless.",
    // The Viva Wave option closed 2026-11-10 (Q3 2026 quarterly report, 분기보고서, filed 2026-11-16).
    reviewBy: "2027-06-30",
    channelMateriality: "minor",
    // "Its cosmetics volume runs through China, duty-free and Olive Young" was the
    // claim baca908 struck from Amorepacific's note, and it is as stale here: its
    // own driver card puts North America (12% of H1 2026 revenue) above China
    // (10%). What the filings show instead: Beauty 49.1% of H1 2026 revenue (the
    // revenue note), Korea 65.9% (the geographic table, duty-free included).
    // "Beauty", not "cosmetics": from FY2026 the segment also holds Dr.Groot (hair care), Euthymol
    // (toothpaste, outside the cosmetics basket) and Physiogel — the revenue note's re-map.
    channelNote:
      "The Beauty segment (from FY2026 also holding Dr.Groot, Euthymol and Physiogel) is about half of its " +
      "revenue, beside household goods and beverages, and about two-thirds of its revenue is sold in Korea, " +
      "duty-free included. Amazon is a small part of the business, and its slots there are places in Amazon's " +
      "ranking, not sales.",
    brands: [
      {
        brand: "The History of Whoo",
        brandJa: "ドフー",
        // 더후 / THE WHOO is the 2023 rebrand, used in every 2025–2026 filing and
        // on thewhoo.com (seller (주)엘지생활건강). THIS MADE A KEY LIVE: the old
        // brandKo 후 is one syllable, below MIN_HANGUL_ALIAS_LENGTH, so it never
        // matched anything; 더후 clears the floor. Both new keys were run over
        // the 1,465 banked titles (2026-09-29) and moved no attribution.
        brandKo: "더후",
        aliases: ["The Whoo"],
        confidence: "verified",
      },
      { brand: "Su:m37", brandJa: "スム37", brandKo: "숨37", confidence: "verified" },
      { brand: "O HUI", aliases: ["OHUI"], brandJa: "オフィ", brandKo: "오휘", confidence: "verified" },
      { brand: "belif", brandJa: "ビリーフ", brandKo: "빌리프", confidence: "verified" },
      { brand: "CNP", brandJa: "シーエヌピーラボラトリー", brandKo: "CNP차앤박", confidence: "verified" },
      { brand: "VDL", confidence: "verified" },
      { brand: "The Face Shop", brandJa: "ザフェイスショップ", brandKo: "더페이스샵", confidence: "verified" },
      {
        brand: "Beyond",
        brandKo: "비욘드",
        // "Beyond Perfecting" is Clinique's flagship foundation/concealer line
        // and charts on the ladders this board reads, so the bare English word
        // cannot be a key. 비욘드 cannot collide in any of the six
        // Latin/Japanese marketplaces, so the brand keeps a live key.
        neverMatch: ["Beyond"],
        confidence: "verified",
      },
      { brand: "Isa Knox", brandKo: "이자녹스", confidence: "verified" },
      {
        brand: "CARE ZONE", brandKo: "케어존",
        // Stays `likely`: the owner rests on one primary record (the trademark
        // register), and the company's own brand list no longer carries it.
        confidence: "likely",
        note:
          "KIPRIS class-03 CARE ZONE (케어존) marks are held by LG H&H (주식회사 엘지생활건강; latest filed 2022, " +
          "e.g. " +
          "40-2022-0018283). The brand is absent from LG H&H's own brand list and from the FY2025 / H1 2026 " +
          "DART brand tables, so it may be dormant.",
      },
      {
        brand: "hince", brandJa: "ヒンス", brandKo: "힌스", stakePct: 75, consolidated: true, to: "2026-11-10", confidence: "verified",
        note:
          "via Viva Wave (비바웨이브) — 75% for ₩44.4bn (signed 2023-09-25, closed 2023-11-20), with a call/put " +
          "on the remaining 25% from three years after closing. hince.co.kr seller of record is Viva Wave " +
          "(주식회사 비바웨이브).",
      },
      // The second era starts on the day the option price was paid: the board approved buying the last 25%
      // on 2026-11-03 (특수관계인으로부터 주식의 취득) and the Q3 2026 report records the ₩15,378mn as paid on
      // 2026-11-10.
      {
        brand: "hince", brandJa: "ヒンス", brandKo: "힌스", stakePct: 100, consolidated: true, from: "2026-11-10", confidence: "verified",
        note:
          "via Viva Wave (비바웨이브), 100% since 2026-11-10: LG H&H exercised its option on the remaining 25% " +
          "(10,893 shares, held by Viva Wave's director 허재석) for ₩15.38bn, approved 2026-11-03 and paid " +
          "2026-11-10 (LG H&H Q3 2026 quarterly report, 분기보고서). hince.co.kr seller of record is Viva Wave " +
          "(주식회사 비바웨이브).",
      },
      // TWO ERAS. This row used to be a single 100% era from 2025-01-01 — a
      // date no filing carries — so every banked day before 2025 resolved to
      // NO owner for a brand LG H&H had controlled since 2022, and Jan–Jul 2025
      // read 100% when it was 65%. Both boundaries are now filed dates: the
      // 타법인출자 최초취득일자 for the first, the company history ('2025.08.')
      // for the second. The history gives only the month, so the second
      // boundary is the first of that month.
      //
      // Kept as two eras rather than one 100% era from 2022-06-09 noted "was
      // 65% until 2025-08": two eras put that in the field the lookup reads,
      // so no banked day before Aug 2025 reads a stake that was not true then.
      // A single era was considered only because the step-up's exact day is
      // unknown.
      {
        brand: "The Creme Shop", stakePct: 65, consolidated: true, from: "2022-06-09", to: "2025-08-01",
        confidence: "verified",
        note:
          "65% bought 2022-06-09 (the first-acquisition date in LG H&H's equity-investment table, " +
          "타법인출자 최초취득일자), held directly by LG H&H, consolidated.",
      },
      {
        brand: "The Creme Shop", stakePct: 100, consolidated: true, from: "2025-08-01", confidence: "verified",
        note:
          "Residual 35% bought Aug 2025 (company history; day not disclosed — first-of-month boundary) " +
          "from sellers Insil Kim and Sunna Kim, at a price set by an ICC arbitration award: " +
          "USD 66.8mn paid, against a liability estimated earlier at ₩144.6bn (USD 98.4mn) (DART Q3 2025 " +
          "quarterly report, 분기보고서). Held directly by LG H&H, not via LG H&H USA or The Avon Company, so " +
          "the 2026-09-01 " +
          "Avon sale did not take it.",
      },
      {
        brand: "Dr.Groot", brandKo: "닥터그루트", confidence: "verified",
        note:
          "Beauty division from FY2026 (moved from HDB per the reclassification note in the H1 2026 " +
          "half-year report, 반기보고서; " +
          "FY2024–25 figures are pre-move).",
      },
      {
        brand: "Physiogel", brandKo: "피지오겔", from: "2020-05-29", confidence: "verified",
        // THE NAME IS NOT LG H&H'S EVERYWHERE. GSK sold the brand in pieces in
        // 2020: Asia-Pacific and North America to LG H&H, Europe and Latin America to
        // three Strüngmann-family companies. Physiogel is a pharmacy derma
        // staple of exactly the European moisturiser and sun lists the shelf
        // is about to read, so without this every one of those listings would
        // be a K-brand slot credited to 051900.KS. Japan is in Asia-Pacific and
        // the US in North America; the four European marketplaces are out.
        // The territory is the FILED wording (the same filings the company
        // history's Physiogel event reads), not the press release's shorter
        // "Asia and North America".
        rights: {
          markets: ["US", "JP"],
          territory: "Asia-Pacific and North America",
          elsewhere:
            "Europe went to Strüngmann-family companies in the same 2020 sale: Klinge Pharma (Germany, " +
            "Austria, France) and Aristo Pharma (Spain, Portugal, Italy, Poland, Ukraine); Megalabs took " +
            "Brazil, Mexico and Chile. physiogel.de is published by Klinge Pharma GmbH (Holzkirchen), " +
            "physiogel.es carries '© Aristo Pharma', and physiogel.co.uk forwards to aristo-pharma.com; " +
            "physiogel.com is LG H&H's (© LG H&H Co., Ltd.). Checked 2026-10-07.",
          source:
            "LG H&H H1 2020 반기보고서 (DART rcpNo 20200814000577), II new business: '아시아퍼시픽 및 북미 " +
            "지역 사업권'; LG Corp. release 2020-02-20 (lg.co.kr/media/release/21587): '피지오겔의 아시아와 " +
            "북미 사업권을 … GSK로부터 인수하는 계약을 체결했다'. Europe: apotheke adhoc, 2020-03-04, " +
            "'Klinge/Aristo übernehmen Physiogel'.",
        },
        note:
          "Asia-Pacific and North America rights only (as filed), bought from GSK for £125m, closed 2020-05-29 (LG release " +
          "2020-06-02). The release also planned Turkey/CIS rights; completion not verified. KIPRIS: " +
          "PHYSIOGEL class 03 reg. 40-0572086, filed by Stiefel, now held by LG H&H (주식회사 엘지생활건강). " +
          "Moved HDB → " +
          "Beauty from FY2026.",
      },
      {
        // A device brand bought from LG Electronics — mapped like medicube
        // AGE-R, because a device can title a beauty listing. DART gives the
        // month only ('LG 프라엘(Pra.L) 브랜드 양수', 2025.06); the day is the
        // press announcement's, so a boundary inside June is soft by days.
        brand: "Pra.L",
        brandKo: "프라엘",
        aliases: ["LG Pra.L"],
        from: "2025-06-23",
        confidence: "verified",
        note:
          "Beauty-device brand acquired from LG Electronics (066570.KS). DART: trademark acquisition (상표권 " +
          "양수) 2025.06; the " +
          "2025-06-23 day is the press announcement date. KIPRIS class 03 reg. 40-1683599 (filed by " +
          "LG Electronics, LG전자) and class 10 (registered 2026-01-05) are held by LG H&H (주식회사 엘지생활건강).",
      },
    ],
  },
  {
    id: "clio",
    nameKo: "주식회사 클리오",
    nameEn: "CLIO Cosmetics",
    ticker: "237880.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 ([기재정정], filed 2026-08-14) — brands, holders, IP
    // table and subsidiaries.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814004258",
    revenueNote:
      "Founder-controlled since incorporation (1997-05-31; predecessor trading company, 클리오 상사, 1993; " +
      "the founder, 한현옥, CEO since " +
      "1993-10): the founder 48.57%, family 62.06% at 2026-06-30 (a daughter, 홍명하, 13.16%, up from 11.81% on " +
      "on-market buys 2026-02-20 to 06-24; spouse 0.33%). The filing records no change of largest " +
      "shareholder since incorporation. A ₩8.4bn zero-coupon exchangeable bond (Jan 2026) can deliver " +
      "546,730 treasury shares (~3.0%) at ₩15,406 until 2030-12-27 — an overhang, not a control issue. H1 " +
      "2026 sales ₩165.2bn: eye 33%, skincare 25%, base 23%, lip 17%; export 42%. No own factories: the " +
      "top suppliers in H1 2026 were Cosmax (₩38.5bn), C&C International (₩11.2bn), Kolmar Korea " +
      "(₩6.0bn) and Intercos Korea (₩4.7bn) — manufacturing links, not ownership. Also runs the body-care " +
      "brand TYPE NUMBER and TRUERX supplements (via 62.5%-owned CLIO Lifecare, 클리오라이프케어), neither " +
      "mapped. ROUTE TO MARKET: CLIO ran its own Club Clio brand-store chain (100+ stores in 2018) and " +
      "closed the last in H1 2022; online and health-and-beauty (H&B) stores were 66% of Q1 2023 sales " +
      "(IB Tomato, 2023-06-30).",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      { brand: "CLIO", brandJa: "クリオ", brandKo: "클리오", confidence: "verified" },
      { brand: "peripera", brandJa: "ペリペラ", brandKo: "페리페라", confidence: "verified" },
      { brand: "goodal", brandJa: "グーダル", brandKo: "구달", confidence: "verified", note: "NOT related to GOODAI GLOBAL — different company" },
      { brand: "Dermatory", brandKo: "더마토리", confidence: "verified" },
      {
        brand: "Twinkle Pop", confidence: "verified",
        note:
          "CLIO's own indie brand; the company history (연혁) dates its launch to 2019-12. KIPRIS class 03 " +
          "'twinkle pop' reg. " +
          "40-1663490 (filed 2019-09-30) is held by CLIO (주식회사 클리오) and is the only twinkle pop mark in " +
          "KR. " +
          "The same number appears in CLIO's H1 2026 IP table.",
      },
      {
        brand: "healing bird",
        // A new matcher key: four Hangul syllables, a KIPRIS-registered class-03
        // mark held by CLIO. Run over the 1,465 banked titles on 2026-09-29; it
        // moved no attribution. The closed-up 'Healingbird' the filing also
        // uses normalises to a different needle and is deliberately NOT a key
        // until it has had the same banked-corpus check.
        brandKo: "힐링버드",
        confidence: "verified",
        note:
          "CLIO's hair-care brand (H1 2026 business overview, 사업의 개요). KIPRIS class 03: HEALING BIRD reg. " +
          "40-1260753 and the Korean form (힐링버드) reg. 40-1260754 (both filed 2016-11-14), held by CLIO " +
          "(주식회사 클리오); both numbers are in the " +
          "filing's IP table. The overview also writes it closed up as 'Healingbird'.",
      },
    ],
  },
  {
    id: "shinsegae-intl",
    nameKo: "주식회사 신세계인터내셔날",
    nameEn: "Shinsegae International",
    ticker: "031430.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — the current primary record.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003714",
    // "AMUSE is a small part" was unmeasured; the filing's own subsidiary
    // summary measures it, so the note quotes the figure.
    revenueNote:
      "Fashion + cosmetics. Cosmetics was ₩253.5bn, 43.2% of H1 2026 continuing sales, of which " +
      "AMUSE Korea ((주)어뮤즈코리아) contributed ₩23.5bn, ~9% (FY2025 ₩52.2bn). The rest is imported " +
      "fragrance " +
      "and cosmetics (Diptyque, Hermès perfume, Byredo, Loewe perfumes, Hourglass, Laura Mercier) plus own " +
      "brands VIDIVICI, YUNJAC, Swiss Perfection and Poiret, none of them mapped. The JAJU lifestyle unit " +
      "went to affiliate Shinsegae Casa (신세계까사) for ₩91.7bn with a 2026-01-01 transfer date and is now " +
      "a discontinued operation. Controlled by Shinsegae Inc. (신세계) 39.71% plus Shinsegae Inc.'s own " +
      "largest shareholder (정유경, 29.77% of it) with 15.45% directly (55.16%) at 2026-06-30.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "AMUSE",
        brandKo: "어뮤즈",
        stakePct: 100,
        consolidated: true,
        // THE CLOSING DATE, not the board date — and not 2022. The row used to
        // say 2022-08-02: the board resolved on 2024-08-02 (so the year was a
        // typo) and that is the DECISION anyway; full payment and 100%
        // ownership are dated 2024-10-08 in the amended acquisition filing.
        // As written it credited AMUSE to 031430 for ~26 months Snow Corp
        // still owned it — a correction of a wrong date, not a new era.
        from: "2024-10-08",
        // Bite Beauty's "Amuse Bouche" lipstick line persists on Amazon
        // through resellers, and the word is ordinary French besides.
        neverMatch: ["AMUSE"],
        confidence: "verified",
        source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241008800179",
        note:
          "100% for ₩71.32bn cash, board-approved 2024-08-02 and closed 2024-10-08. Sellers: Snow Corp " +
          "(NAVER holds 90%) with 290,000 common shares, and other holders with 83,737 RCPS, together all " +
          "373,737 shares. The acquired AMUSE ((주)어뮤즈) renamed itself AMUSE Korea ((주)어뮤즈코리아) in " +
          "2025 and was still 100% owned at 2026-06-30 after a ₩3.0bn top-up in H1 2026. KIPRIS class 03: " +
          "the Korean form (어뮤즈) reg. 40-1480952 and Amuse reg. 40-1800618 are held by AMUSE Korea. The " +
          "amusemakeup.com seller of record is AMUSE Korea (주식회사 어뮤즈코리아, BRN 392-87-00797) at " +
          "Dosan-daero 138 (도산대로 138), the address in SI's filing. AMUSE's CEO (이승민) is now an SI co-CEO " +
          "(Cosmetics Division 2, 코스메틱2부문).",
      },
    ],
  },
  {
    id: "manyo",
    nameKo: "주식회사 마녀공장",
    nameEn: "Manyo Factory",
    ticker: "439090.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — holders, the SPV's own holders, brand list.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002458",
    // The percentage moved with no share changing hands: the block is the same
    // 8,494,598 shares throughout, and option exercises grew the denominator.
    // A screen comparing 51.87% to 51.82% would read a sale that never happened.
    // AND THE SELLER DID NOT FULLY LEAVE: L&P rolled 36.63% into the buying
    // SPV, so it kept ~19% look-through the day it "sold out" (0.3663 ×
    // 0.5187). Direct 0.00%, indirect not zero. That is an interest running UP
    // from a private company into this listed one — never a read-through,
    // which runs from a listed company down to a private brand owner (the
    // lnp-cosmetic row now says so; it used to say "not a read-through TODAY").
    revenueNote:
      "THE SELLER KEPT ~19%: control passed from L&P Cosmetic (엘앤피코스메틱) to its buyer, K-Beauty " +
      "Holdings (케이뷰티홀딩스 유한회사), on 2025-04-30 (8,494,598 shares, 51.87% at closing), but L&P " +
      "rolled 36.63% into that vehicle, so it kept ~19% look-through (0.3663 × 0.5187) at closing, held " +
      "as a financial asset with no significant influence; its current share of the vehicle is not " +
      "disclosed. The block is unchanged since; option exercises diluted it to 51.85% by 2025-12-31 and " +
      "to 51.82% of 16,393,260 shares at 2026-06-30. The vehicle (₩190.0bn equity, effectively no debt, " +
      "FY2025) is KL&Partners-led, not KL&Partners-owned. At closing its holders were a PEF whose GP and " +
      "decision-maker is KL&Partners (케이엘앤파트너스) — 케이엘위치 사모투자 합자회사, 42.25% (42.0% at " +
      "2026-06-30) — the SELLER L&P Cosmetic 36.63% (rolled over) and a second PEF " +
      "(케이디비케이엘중소중견밸류업제2호사모투자합자회사) 21.12%; the filings give no English name for either " +
      "fund. 100% subs: Manyo Gongjang Japan and Manyo Factory US LLC (set up 2026-01-22). Route to " +
      "market per press (Asiae CORE, 2024-04-24): Olive Young at home; Japan moving from online to " +
      "offline; US Costco and Ulta placements planned for 2024.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      { brand: "ma:nyo", brandJa: "マニョ", brandKo: "마녀공장", aliases: ["manyo", "manyo factory"], confidence: "verified" },
      {
        brand: "Our Vegan",
        // A new matcher key: the form Manyo's own filing uses, held on KIPRIS
        // by (주)마녀공장. Run over the 1,465 banked titles on 2026-09-29; it
        // moved no attribution.
        brandKo: "아워비건",
        confidence: "verified",
        note:
          "Manyo's in-house vegan skincare brand (H1 2026 half-year report, 반기보고서). KIPRIS class 03: Our " +
          "Vegan reg. 40-1730425, the Korean form (아워 비건) reg. 40-2164957 and OURVEGAN ma:nyo reg. " +
          "40-2020608 are held by Manyo Factory ((주)마녀공장).",
      },
    ],
  },
  {
    id: "able-cnc",
    nameKo: "주식회사 에이블씨엔씨",
    nameEn: "Able C&C",
    ticker: "078520.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — listing history, the IMM chain, export share, subs.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001673",
    revenueNote:
      "KOSDAQ 2005-02-04, transferred to KOSPI 2011-09-07. IMM PE control: Leaf&Vine (리프앤바인) 61.52% " +
      "(group 62.01%) at 2026-06-30, and Leaf&Vine ← Venus Two (비너스투 유한회사) 48.54% ← IMM Rosegold 3 " +
      "PEF (아이엠엠로즈골드3사모투자전문회사) 83.81%. On 2026-06-26 the Leaf&Vine block was pledged " +
      "against a ₩173.2bn share-backed loan (KB Securities + 2 " +
      "others; maintenance ratio 117.65%), replacing a ₩90.0bn pledge to a Hana Securities-led group of " +
      "2025-09-30. That is a larger financing, not a sale. 1,050,735 treasury shares were cancelled on " +
      "2026-08-31 (KRX change-listing 2026-09-18: 26,014,161 -> 24,963,426 shares), so the same 16,002,699 " +
      "shares are ~64.1% (group ~64.6%) on the post-cancellation count. CHANNEL RESET: on 2025-12-11 the " +
      "board resolved to exit all directly-operated stores and duty-free, a ₩66.9bn business equal to " +
      "25.36% of FY2024 revenue, with growth to come from export and overseas online. Duty-free ended " +
      "2025-12-31; the stores were scheduled to close in stages from 2025-12-13 to 2026-08-24 " +
      "(provisional dates per the filing; own stores were still 5.5% of H1 2026 separate sales, and " +
      "completion is not separately disclosed). H1 2026 consolidated revenue ₩126.6bn; separate sales " +
      "69.8% export. MERZY sits in 100% sub MeFactory (㈜미팩토리). A'PIEU was shopped and shelved (see " +
      "brand note).",
    reviewBy: "2027-06-30",
    // WAS 'minor', and deliberately NOT carried forward. That declaration rested
    // on "sells primarily through Korean offline stores", which the company's
    // own 2025-12-11 filing refutes: it is closing those stores and names
    // Amazon as a growth channel. Keeping 'minor' beside a note that says the
    // opposite would ship a contradiction, and choosing a new value is a human
    // judgement nobody has made yet — so the honest default stands until then.
    channelMateriality: "unassessed",
    channelNote:
      "The P&L's route to market changed in 2026: on 2025-12-11 the " +
      "board resolved to close every directly-operated store and exit duty-free (25.4% of FY2024 revenue), " +
      "and named export and overseas online as the growth channels, with Amazon and TikTok Shop by name. " +
      "H1 2026 separate sales were 69.8% export, through 100% subsidiaries in Japan, the US, China and " +
      "(from 2026) the UK as well as distributors. The US subsidiary sold ₩26.8bn in H1 2026, against " +
      "₩35.0bn in all of FY2025 and ₩14.8bn in FY2024 (before consolidation eliminations). Amazon's share " +
      "of revenue is not disclosed, so the materiality call is a judgement, not a measurement. The " +
      "earlier 'minor' rested on the offline-store premise this refutes, so it is withdrawn pending a " +
      "re-judgement.",
    brands: [
      { brand: "MISSHA", brandJa: "ミシャ", brandKo: "미샤", confidence: "verified" },
      {
        brand: "A'PIEU", aliases: ["APIEU"], brandJa: "アピュー", brandKo: "어퓨", confidence: "verified",
        note:
          "Shopped and SHELVED. After a 2025-07-18 thebell report, Able C&C disclosed that Samjong KPMG was " +
          "advising on a possible A'PIEU sale. On 2026-05-12 it filed a confirmed denial saying it would no " +
          "longer pursue a sale. This is not a divestiture; do not reopen it without a new filing. KIPRIS: " +
          "A'pieu reg. 40-1561640 and the Korean form (어퓨) reg. 45-0040284 are held by Able C&C (주식회사 " +
          "에이블씨엔씨).",
      },
      {
        brand: "MERZY", brandJa: "マージー", brandKo: "머지",
        stakePct: 100,
        consolidated: true,
        confidence: "verified",
        note:
          "Held through 100% subsidiary MeFactory (㈜미팩토리; Able C&C since 2018-12-14; H1 2026 sales " +
          "₩8.1bn before eliminations). KIPRIS: 17 registered class-03 MERZY marks (e.g. reg. 40-1596261; " +
          "apps 40-2019-0034802, 40-2020-0051697) and the Korean form (머지) reg. 40-1241938 are held by " +
          "MeFactory. The merzy.co.kr seller of record is MeFactory (㈜미팩토리), BRN 206-87-00972, whose " +
          "representatives (대표자: 신유정, 송희용) are Able C&C's CEO and its head of finance, both co-CEOs " +
          "of MeFactory. The consolidated sub Merzy Cosmetic (㈜머지코스메틱, 100% held by " +
          "MeFactory) is a near-empty shell (assets ₩3.1mn) and NOT the brand owner.",
      },
    ],
  },
  {
    id: "vt",
    nameKo: "주식회사 브이티",
    nameEn: "VT Co.",
    ticker: "018290.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — segment table, 타법인출자, holders.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001156",
    // The old note ("diversified … cosmetics is one segment") understated a
    // business the company's own segment table puts at ~94% cosmetics.
    revenueNote:
      "Cosmetics is about 94% of revenue: H1 2026 ₩231.3bn of ₩246.0bn, and FY2025 ₩409.2bn (93.6%). " +
      "Laminating, via 100% sub GMP (㈜지엠피) spun off 2023-07-03, is 5.9%. Cube Entertainment (a 30.61% " +
      "stake bought from IHQ for ₩29.1bn in Feb 2020 — press: Asiae CORE, 2020-02-25) was " +
      "deconsolidated on a 2024-07-22 partial sale and is now a 9.34% equity-method stake; Cube, listed as " +
      "an affiliate (관계사), separately holds 4,294,839 VT shares (12.85% since the 2026-10-20 cancellation) inside the founder's group. VT Cosmetics is " +
      "in-house: VT Cosmetic (㈜브이티코스메틱) was absorbed by the listed GMP (㈜지엠피) on 2019-10-11, " +
      "which was renamed VT GMP (브이티지엠피) and then VT (브이티) on 2023-07-03. Finished goods are bought " +
      "from ODMs Cosmecca Korea (코스메카코리아) and 65.62%-owned consolidated sub ENC (㈜이앤씨; raised " +
      "from 55.67% on 2025-07-24 per VT's acquisition-decision filing of that date); the filing says Reedle " +
      "Shot is made via ENC. The largest shareholder, one of two co-CEOs (정철), holds 5,925,531 shares and " +
      "the group 13,714,039, unchanged through 2026-11-20 (5% reports for a share pledge on 2026-08-28 and " +
      "loan extensions on 2026-09-11, 2026-10-02 and 2026-11-20): 16.96% / 39.25% of 34,941,838 shares, and " +
      "17.73% / 41.04% of 33,416,480 since VT bought back 1,219,878 shares for ₩15.0bn (2026-08-14 to " +
      "10-06) and cancelled all 1,525,358 treasury shares on 2026-10-20 (KRX change-listing effective " +
      "2026-11-05).",
    reviewBy: "2027-06-30",
    channelMateriality: "material",
    channelNote:
      "Cosmetics is nearly all of its revenue and most of its sales are abroad, with Amazon one of its " +
      "shelves there.",
    brands: [
      {
        brand: "VT Cosmetics", brandJa: "ブイティコスメテックス", brandKo: "브이티", aliases: ["VT", "Reedle Shot", "리들샷", "VTCOSMETICS"], consolidated: true, confidence: "verified",
        note:
          "In-house since the 2019-10-11 merger of VT Cosmetic (㈜브이티코스메틱) into the listed company. " +
          "KIPRIS class 03: VT COSMETICS reg. 40-1535281 and 40-1502038 were filed by VT Cosmetic and are now " +
          "held by VT (주식회사 브이티); REEDLE SHOT reg. 40-2161432 and the Korean form (리들샷) reg. " +
          "40-2192517 are held by VT. Made by ODMs Cosmecca Korea and 65.62%-owned sub ENC (㈜이앤씨; Reedle " +
          "Shot via ENC); these are manufacturing links, not ownership.",
      },
    ],
  },
  {
    id: "ifamily-sc",
    nameKo: "주식회사 아이패밀리에스씨",
    nameEn: "iFamily SC",
    ticker: "114840.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — brands, company history, holders.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813000938",
    revenueNote:
      "KOSDAQ since 2021-10-28. Started as a wedding platform (아이웨딩, 2000) and entered cosmetics in 2016 " +
      "with rom&nd; cosmetics was ~95% of H1 2026 sales (wedding/living/app 5%). Four brands per the H1 " +
      "2026 half-year report (반기보고서): rom&nd, &nd by rom&nd (launched 2023-03 with Japan's Lawson " +
      "convenience stores), " +
      "Nuse (2023-06) and RDRD (skincare, 2026-02). The founder-CEO (김태욱) holds 28.40%; the group holds " +
      "43.34%, incl. a co-CEO (김성현) at 14.00%, at 2026-06-30. The rise from 41.70% is almost entirely the " +
      "2026-06-11 treasury-share cancellation (17,319,900 → 16,681,385 shares); the only holding change is " +
      "+7,970 shares to a director from the 2026-05-21 treasury-share staff bonus, not market buying; the " +
      "same holdings stand at 2026-09-30 (Q3 2026 quarterly report, 분기보고서). Marubeni Corporation, through " +
      "its 100%-owned Welliant Co., Ltd. (웰라이언트 주식회사), tendered for 20–28% of the shares at ₩12,000 " +
      "(2026-10-23 to 11-11) with the board's support. It FAILED: 3,084,986 shares (18.5%) were tendered, " +
      "short of the 3,336,277 minimum, so none were bought, the side letter with the two co-CEOs never took " +
      "effect and Marubeni holds no shares (tender result report, 공개매수결과보고서, 2026-11-13). No change " +
      "of control.",
    reviewBy: "2027-06-30",
    channelMateriality: "material",
    // First judged on a one-day probe of Japan's Makeup ladder (2026-09-20).
    // Where rom&nd holds slots is the profile's live line now (shelfPresence.ts),
    // not prose here: the note says only why the label was given.
    // It does split exports from domestic sales (exports 62.7% of H1 2026), so
    // "no regional split" read as if it split nothing: what it withholds is where.
    channelNote:
      "Cosmetics is nearly all of its sales, most of them exported, and rom&nd is sold on Amazon; it does " +
      "not disclose where its exports go, so how large a part of the business Amazon is cannot be measured.",
    brands: [
      {
        brand: "rom&nd", brandJa: "ロムアンド", brandKo: "롬앤", aliases: ["romand"], confidence: "verified",
        note:
          "KIPRIS class 03: rom&nd in Korean (롬앤) reg. 45-0073281 and rom&nd reg. 40-1290213 held by " +
          "iFamily SC (주식회사 아이패밀리에스씨); the romand.co.kr seller-of-record footer names iFamily SC, " +
          "BRN 120-86-00633, co-CEOs (대표자: 김태욱, 김성현) — the same BRN and co-CEOs as the DART company " +
          "card and the H1 2026 half-year report (반기보고서).",
      },
      // Two in-house brands the map was missing. New matcher keys, all four
      // (Nuse, 누즈, RDRD, 알디알디) run over the 1,465 banked titles on
      // 2026-09-29: none moved an attribution. No brandJa for either — none
      // was verified, and a katakana name is never transliterated by hand.
      {
        brand: "Nuse", brandKo: "누즈", confidence: "verified",
        note:
          "In-house vegan colour-cosmetics brand launched 2023-06. KIPRIS: nuse reg. 40-2272233 and the " +
          "Korean form (누즈) reg. 40-2320981 (class 03/21/25) held by iFamily SC (주식회사 아이패밀리에스씨).",
      },
      {
        brand: "RDRD", brandKo: "알디알디", confidence: "verified",
        note:
          "In-house skincare brand launched 2026-02. KIPRIS: RDRD reg. 40-2518537 held by iFamily SC " +
          "(주식회사 아이패밀리에스씨). The Korean form (알디알디) comes from the half-year report (반기보고서) " +
          "alone — KIPRIS has only the Latin RDRD mark.",
      },
    ],
  },
  {
    id: "tonymoly",
    nameKo: "주식회사 토니모리",
    nameEn: "TONYMOLY",
    ticker: "214420.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 — the brand list, subsidiaries and the ODM product
    // table. The latest state of control is the 2026-09-03 최대주주변경
    // (DART 20260903800469) and 최대주주등소유주식변동신고서 (20260903800415).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003383",
    // A LARGEST-SHAREHOLDER CHANGE THAT IS NOT A CHANGE OF CONTROL. A screen
    // keyed on the top holder's name would flag this; the family group did not
    // move. Also recorded: the ODM subsidiary's third-party output, because
    // that is how a customer's brand ends up in this ticker's filing without
    // being its brand.
    revenueNote:
      "KOSPI since 2015-07-10. LARGEST SHAREHOLDER CHANGED 2026-09-03 by an intra-family gift of 4,860,000 " +
      "shares: the founder-chairman (배해동) went from 27.81% to 7.61% and his daughter (배진형; listed as his " +
      "child, 자녀, in the H1 2026 report; co-CEO since 2026-03-31) from 6.30% to 26.50%. The gift left the " +
      "related-party group's 12,724,600 shares (52.90%) unchanged. The H1 2026 report's 53.00% is at the " +
      "2025-12-31 register close; the 0.10pp gap is a 25,400-share on-market sale by his son (배성우) on " +
      "2026-02-11, first reported in the 2026-09-03 filing. The founder " +
      "still files his 5% report as the de facto controlling shareholder (사실상지배주주): a succession, not " +
      "a change of control, so screen on 214420 rather than the holder's name. The H1 2026 half-year " +
      "report (반기보고서) names two more in-house brands: TUNE9 " +
      "(튠나인, clean beauty, 2021) and BONCEPT (본셉, Daiso channel, 2024-04; in 1,700 Welcia stores in " +
      "Japan from 2026-03). The 100% subsidiary Megacos (메가코스) is an OEM/ODM. The same product table " +
      "names " +
      "third-party output for medicube and forment (both APR), Arencia, Jung Saem Mool, ELROEL and " +
      "Vaseline. That is manufacturing margin, never ownership. Also runs pet-food subsidiaries (오션, " +
      "베이펫), ~4% of H1 2026 revenue.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "TONYMOLY", brandJa: "トニーモリー", brandKo: "토니모리", confidence: "verified",
        note:
          "KIPRIS class 03: TONYMOLY reg. 40-0980165 and the Korean form (토니모리) reg. 40-0703320 held by " +
          "TONYMOLY ((주)토니모리); the tonymoly.com seller-of-record footer (BRN 114-86-53270, co-CEOs " +
          "(대표이사: 김승철, 배진형)) matches the H1 2026 half-year report (반기보고서) cover.",
      },
      // Two in-house brands the filing names and the map was missing. New
      // matcher keys (TUNE9, 튠나인, BONCEPT, 본셉), run over the 1,465 banked
      // titles on 2026-09-29: none moved an attribution. No brandJa — BONCEPT
      // sells in Japan, but no katakana form was verified. BONCEPT is a brand,
      // not a product line: the filing's own history says '다이소
      // 본셉(BONCEPT)브랜드 런칭', and the marks are the company's.
      {
        brand: "TUNE9", brandKo: "튠나인", confidence: "verified",
        note:
          "Clean-beauty brand launched 2021 (H1 2026 half-year report (반기보고서) II.1). KIPRIS TUNE9 " +
          "(튠나인) reg. 40-1878158, class 03, held by TONYMOLY ((주)토니모리).",
      },
      {
        brand: "BONCEPT", brandKo: "본셉", confidence: "verified",
        note:
          "Daiso-channel brand launched 2024-04; Welcia Japan from 2026-03 (company history (연혁) in the " +
          "H1 2026 half-year report). KIPRIS BONCEPT reg. 40-1423036 and B:ONCEPT (본셉) reg. 40-1413200, " +
          "class 03, held by TONYMOLY ((주)토니모리).",
      },
    ],
  },
  {
    id: "hugel",
    nameKo: "휴젤 주식회사",
    nameEn: "Hugel",
    ticker: "145020.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 (DART; KRX KIND copy acptno 20260814000939, the one
    // actually read while DART refused connections on 2026-09-29).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001402",
    // 44.48% OR ~50.5% — the same shares on two bases. 12,515,173 is every
    // issued share, including treasury shares that carry no vote (1,500,741
    // at 2026-06-30). Over what can vote, the holder has a MAJORITY today,
    // which is what a take-private reading turns on — but the 2026-08-21 EGM
    // approved a hold-and-dispose plan, NOT keeping the block (H1 2026 report,
    // 자기주식 취득ㆍ처분ㆍ소각 계획; the EGM proxy): cancel 1,037,872
    // (300,000 + 735,531 + 2,341) and deliver 447,226 to staff as
    // options/RSUs. The first 300,000 were cancelled on 2026-11-11 (board
    // 2026-11-04, 주식소각결정; registered that day per the Q3 2026 report):
    // issued 12,215,173, treasury 1,185,098. Once delivered, the stake is 5,566,791 / (12,515,173 −
    // 1,037,872) = ~48.5% of the shares that vote. The share basis leads — it
    // is the row's correction. The treasury percentage is stated on the SAME
    // issued count as the 44.48%: 1,500,741 of 12,515,173 is 12.0% (12.2% was
    // the pre-conversion count).
    revenueNote:
      "44.48% OF ISSUED SHARES (45.57% AFTER THE 2026-11-11 CANCELLATION) IS ~50.5% OF THE SHARES THAT " +
      "VOTE — FOR NOW: the largest shareholder, Aphrodite Acquisition Holdings LLC (Cayman), holds 5,566,791 " +
      "of the 12,515,173 shares issued after converting its own CB in July 2026 (unchanged at 2026-09-30), " +
      "and Hugel's treasury shares carry no vote: 1,500,741 at 2026-06-30 (12.0% of issued; 12.2% before " +
      "that conversion), 1,485,098 (11.87%) at the 2026-08-21 EGM (the EGM proxy, 참고서류, filed " +
      "2026-08-06). That EGM approved a hold-and-dispose plan, not keeping the block: 447,226 shares " +
      "(3.57%) go to staff as options/RSUs and the other 1,037,872 (8.29%) are to be cancelled. The first " +
      "300,000 were cancelled on 2026-11-11 (board decision 2026-11-04, 주식소각결정), taking issued shares " +
      "to 12,215,173 and treasury to 1,185,098 (Q3 2026 quarterly report, 분기보고서), so the same stake is " +
      "45.57% of issued; the voting-basis figure does not move (5,566,791 of 11,030,075, 50.47%), as " +
      "treasury shares carried no vote. Once the staff shares are delivered, the same stake is ~48.5% of " +
      "the shares that vote — no longer a majority. The Q3 report's holder table at 2026-09-30 lists " +
      "Aphrodite alone, 44.48% of issued before the cancellation. KOSDAQ since " +
      "2015-12-24. A toxin company with a skincare line: Wellage cosmetics was ₩36.5bn, 14.35% of H1 2026 " +
      "consolidated revenue of ₩254.5bn (toxin 57.8%, filler/skinbooster 25.9%), so the Wellage line " +
      "is a small part of this ticker. Aphrodite's co-largest holders are CBC's C-Bridge V Investment Six " +
      "and Dione Limited (Malta), 42.11% each. The whole stake is pledged: 5,355,651 shares re-pledged " +
      "2026-06-17 for a ₩765bn refinancing (lenders Samsung Securities and FN Hebe, to 2029-06-17), plus " +
      "the 211,140 CB-conversion shares added 2026-07-28. Hugel's own filings place it in the GS business " +
      "group (Fair Trade Commission business group 'GS', 공정위 기업집단 '지에스'), through Dione, whose " +
      "largest investor is GS Corp ((주)GS) at 62.5% (Aphrodite 5% report, 2026-08-04) — group " +
      "membership, not consolidation, so there is no parent link. OPEN, UNRESOLVED: every three months " +
      "since a 2022-07-12 Bloomberg take-private report, Hugel re-files that the holder is reviewing " +
      "'strategic options' and nothing is decided (undecided, 미확정: not a plan, so listing state is " +
      "unchanged); the 2026-11-06 re-filing said the same, and the next is due 2027-02-05.",
    // Set just after the next take-private re-filing (due 2027-02-05), so the
    // staleness gate cannot sleep through it.
    reviewBy: "2027-02-28",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "Wellage", brandKo: "웰라쥬", confidence: "verified",
        note:
          "In-house cosmetics division (H1 2026 ₩36.5bn, 14.35% of revenue); not Humedix. KIPRIS class 03: " +
          "WELLAGE reg. 40-1337480 / 40-1549321 and the Korean form (웰라쥬) reg. 45-0058678 are held by " +
          "Hugel (휴젤 주식회사); the Korean mark was first filed by Hugel Pharma (휴젤파마).",
      },
    ],
  },
  {
    // THE SLUG PREDATES THE RENAME and stays: ids are never reused or changed
    // when a company renames (see `Company.id`). The company became 주식회사
    // 코스리거글로벌 / CosLeaguer Global at the 2026-03-27 AGM; screen on 043710.
    // The old English name here, "Seoulligare", was never the registered
    // spelling either — that was SEOULEAGUER CO., LTD.
    id: "seoulligare",
    nameKo: "주식회사 코스리거글로벌",
    nameEn: "CosLeaguer Global",
    ticker: "043710.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    // H1 2026 반기보고서 (DART; KRX KIND copy acptno 20260814000548, the one
    // actually read while DART refused connections on 2026-09-29).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814000888",
    revenueNote:
      "RENAMED 2026-03-27 from SEOULEAGUER CO., LTD. (주식회사 서울리거), so screen on 043710, not the name; " +
      "the slug predates the rename. 5:1 share consolidation, relisted 2026-05-06, so earlier per-share " +
      "figures are on a 1/5 basis. Now mostly cosmetics: ₩70.1bn, 85.6% of H1 2026 consolidated revenue " +
      "of ₩81.9bn; the rest is toxin/filler distribution (14.3%). Part of that cosmetics line is ODM, not " +
      "brand: the 100% subsidiary CosLeaguer (코스리거) runs a derma-cosmetics ODM plant in Sihwa (시화; " +
      "~₩70bn, operating since 2025-04). The largest shareholder ((주)세심) and its group hold 62.61% of " +
      "voting shares (68.58% incl. " +
      "equity-linked) at 2026-09-08, after off-market buying.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "beplain", aliases: ["be plain"], brandJa: "ビープレーン", brandKo: "비플레인",
        // 85.94 is the audited figure the old 86 was rounded from — the same
        // era, stated precisely, not a stake change. If the minority's put is
        // exercised (first window 2029-08-31), THAT is a new era.
        stakePct: 85.94, consolidated: true, from: "2025-12-26", confidence: "verified",
        // The acquisition decision: 24,471 shares, 85.94%, closing 2025-12-26
        // (KRX KIND copy acptno 20251218000467). It ticks NO put option — the
        // put lives in the shareholders' agreement, so read the notes below,
        // not this filing, for the minority's terms.
        source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251218900467",
        // TWO READINGS of the put were in circulation during review. The H1
        // 2026 notes carry both the ORIGINAL terms (first window 2029-04-03)
        // and a 2026-07-08 amendment moving it to 2029-08-31; the ₩18.97bn
        // figure is the year-end 2025 liability, ₩20.33bn the 2026-06-30 one.
        note:
          "Owner Moments Company ((주)모먼츠컴퍼니; beplain footer BRN 842-86-01047; KIPRIS beplain reg. " +
          "40-2217024 and the Korean form (비플레인) reg. 40-1453792) is 85.94% owned by Moments Holdings " +
          "((주)모먼츠지주), which is 100% owned by this company: listco, then Moments Holdings, then Moments " +
          "Company, a look-through of 85.94%. Acquired 2025-12-26 for ₩81.24bn under the SPA (audited " +
          "consideration ₩81.42bn, provisional goodwill ₩66.8bn). The 14.06% minority holds a PUT against " +
          "Moments Holdings, guaranteed by the listco: a ₩20.3bn liability at 2026-06-30 (₩19.0bn at " +
          "2025-12-31). The first one-month window (up to 50%) opens 2029-08-31 — moved from 2029-04-03 by " +
          "a 2026-07-08 amendment — and the second, for the rest, 2030-04-02. If both are exercised, the " +
          "stake goes to 100%. Moments Holdings has drag-along; the minority has tag-along if Moments " +
          "Holdings sells 30% or more. The whole 85.94% block is pledged under a ₩40bn acquisition loan " +
          "signed 2026-06-29 (H1 2026 half-year report, 반기보고서). The 2025-12-18 acquisition filing ticked " +
          "no put option, so read the shareholders' agreement note, not that filing.",
      },
    ],
  },

  {
    id: "dongkook",
    nameKo: "동국제약 주식회사",
    nameEn: "Dongkook Pharmaceutical",
    ticker: "086450.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "material",
    channelNote:
      "The cosmetics arm (Centellian 24) is about 30% of consolidated revenue (1Q26) and is expanding " +
      "offline in Japan and the US; Amazon is one of its shelves, so the shelf is a relevant channel here, unlike " +
      "for most pharma issuers.",
    // H1 2026 반기보고서 (KRX KIND copy acptno 20260814000307) — DK&Com's 20.62% and the listing date.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814000524",
    revenueNote:
      "KOSDAQ since 2007-05; never KOSPI. The cosmetics arm is now the largest division — 1Q26 Healthcare " +
      "₩99.8bn vs OTC ₩44.5bn + ETC ₩53.7bn — but cosmetics is ₩76.3bn of that Healthcare line, i.e. ~30% " +
      "of consolidated revenue, so the cosmetics line is about 0.3x of the group line, NOT all of it. " +
      "ITS HOLDCO IS PRIVATE: DK&Com Inc. (디케이앤컴, renamed from 동국헬스케어홀딩스 Jan 2026) holds 20.62% and is " +
      "unlisted, so unlike Amorepacific there is no holdco ticker to prefer — 086450 IS the expression. " +
      "NAME TRAPS: not 동국홀딩스 001230.KS (Dongkuk Steel), not 동국생명과학, not 동아제약. Also consolidates a " +
      "separate cosmetics ODM subsidiary, 리봄화장품 Ribom (~₩32.1bn FY2025), reported on its own line — " +
      "Centellian 24 is NOT in it, so a Ribom-made brand appearing on an Amazon list is a distinct ODM row, " +
      "never a second Centellian 24 row, or the roll-up double-counts this ticker. An EGM on 2026-11-27 " +
      "votes on renaming the company 디케이센텔리안 주식회사 (board 2026-10-12); no English name is filed. " +
      "Screen on 086450.",
    // The 2026-11-27 rename EGM: record the result and the new name only once it is filed.
    reviewBy: "2026-12-31",
    brands: [
      {
        brand: "Centellian 24",
        brandKo: "센텔리안24",
        brandJa: "センテリアン24",
        aliases: ["Centellian24", "CENTELLIAN 24", "Madeca Cream", "마데카크림", "マデカクリーム", "ザ マデカクリーム"],
        confidence: "verified",
        note:
          "In-house brand of the Healthcare division since Oct 2015 — no separate entity, no stake, no " +
          "consolidation date; 100% of its revenue has always landed in 086450's top line. OTC Madecassol " +
          "(Korea since 1970) is the pharma ancestor of the same TECA platform.",
      },
      {
        brand: "Madeca Derma",
        aliases: ["MADECA DERMA"],
        confidence: "verified",
        note: "The US-facing name for the Madeca line of Centellian 24 — a sub-line, not a sibling brand.",
      },
    ],
  },

  {
    id: "pharma-research",
    nameKo: "주식회사 파마리서치",
    nameEn: "Pharma Research",
    ticker: "214450.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // H1 2026 반기보고서 (KRX KIND copy acptno 20260814002436) — listing date, revenue mix, the cosmetics
    // line's name; holders re-read in the Q3 2026 quarterly report (분기보고서).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002997",
    channelNote:
      "Read any absence of Rejuran as unproven: " +
      "until the brand key was corrected the matcher was looking for the two consecutive words " +
      "'Rejuran Cosmetic', which no product title carries, so the shelf could not have found it.",
    revenueNote:
      "KOSDAQ since 2015-07-24. A PDRN/PN medical-aesthetics company whose cosmetics line (Rejuran " +
      "Cosmetic, 리쥬란 코스메틱) rides the same platform as its injectables: cosmetics was 31.5% of H1 2026 " +
      "revenue, medical devices 54.2% (H1 2026 half-year report, 반기보고서), so cosmetics is a part of the " +
      "P&L, not the business. Largest holder 정상수, 30.80% at 2026-09-30.",
    reviewBy: "2027-06-30",
    brands: [
      {
        // THE SHELF NAME, not the descriptive one. Titles read "Rejuran
        // Healer", "Rejuran Turnover Ampoule" — never "Rejuran Cosmetic",
        // which is how this map distinguished the cosmetics line from the
        // injectable. Since `attributeTitle` needs the whole alias to occupy
        // consecutive words, the old key could not fire on any real listing,
        // and the resulting silence looked like evidence of absence.
        brand: "Rejuran",
        brandKo: "리쥬란",
        aliases: ["Rejuran Healer"],
        confidence: "verified",
        note:
          "The cosmetics line only. The PDRN/PN injectable sold under the same name is a prescription " +
          "device, outside consumer beauty, so a shelf hit here is cosmetics.",
      },
    ],
  },
  {
    id: "neopharm",
    nameKo: "주식회사 네오팜",
    nameEn: "NeoPharm",
    ticker: "092730.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // Q3 2026 분기보고서 (filed 2026-11-13) — share counts, treasury (386,733), the holder table and, after
    // the period, It's Hanbul's 2026-11-04/05 buying; the H1 2026 report names the brands.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261113000886",
    parent: {
      companyId: "its-hanbul",
      stakePct: 43.16,
      consolidated: true,
      from: "2017-05-01",
      confidence: "verified",
      note:
        "CONSOLIDATED ON DE FACTO CONTROL, not equity-methoded — the case this field exists to get right. " +
        "It's Hanbul's FY2025 사업보고서 lists 네오팜 under 연결대상 종속회사 with 지배력판단근거 " +
        "'사실상지배력' and states that although the holding is under 50% it can determine NeoPharm's " +
        "financial and operating policies. THE PERCENTAGE HAS A BASIS: 43.16% is voting shares excluding " +
        "treasury (6,751,100 of 15,641,256) after on-market buying on 2026-11-04/05 (It's Hanbul 5% report, " +
        "2026-11-09; NeoPharm's Q3 2026 report); that is 42.12% of issued shares, and the 잇츠한불 외 3인 " +
        "group holds 43.34% of issued. At FY2025 the same basis read 41.11% (40.12% of issued), and a " +
        "vendor profile will substitute whichever of these it happens to carry. Control dates from " +
        "2017-05-01, not from the Dec 2015 agreement: 한불화장품 (unlisted) agreed then to buy 27.87% for " +
        "~₩72.1bn, NeoPharm's 최대주주 변경 was disclosed 2016-06-23 at 31.49%, and 잇츠스킨 absorbed its " +
        "own parent 한불화장품 on 2017-05-01 and renamed to 잇츠한불 — which is when THIS ticker became " +
        "the parent. A 2019 제3자배정 유상증자 lifted the stake to ~40%; on-market buying since (+160,200 " +
        "shares in H1 2026 and +160,200 on 2026-11-04/05) took it higher.",
    },
    revenueNote:
      "Derma/barrier specialist, and a CONSOLIDATED subsidiary of It's Hanbul 226320.KS — not independent. " +
      "The brands below are NeoPharm's own, held directly rather than through brand sub-entities; that is " +
      "a statement about what sits UNDER NeoPharm, not about who sits above it. NeoPharm is also where the " +
      "group's profit sits, so 226320's consolidated line reads largely as a NeoPharm read — count the two " +
      "tickers once, not twice.",
    reviewBy: "2027-06-30",
    brands: [
      {
        brand: "Real Barrier",
        brandKo: "리얼베리어",
        // Two dictionary words in the order sunscreen and diaper-rash copy
        // uses verbatim ("creates a real barrier against UVA"). No separator
        // is involved, so no punctuation rule can reach it — only this can.
        neverMatch: ["Real Barrier"],
        // THE PRODUCT LINES ARE KEYS (2026-10-07), so the brand is readable
        // without the bare phrase: the five lines on NeoPharm's own brand page
        // (neopharm.co.kr/en/brand-realbarrier.do), each behind the brand name.
        // None of the five occurs in a banked title. Where copy ends a
        // sentence on "a real barrier" and opens the next with a line word
        // ("…creates a real barrier. Extreme protection SPF50+"), the matcher's
        // sentence rule refuses the assembly (SENTENCE_END in attribution.ts).
        // What no punctuation rule can reach is copy that runs a line word
        // straight on ("a real barrier extreme UV shield"): Extreme and Aqua
        // Soothing are the exposed two, for the day-7 match review of the sun
        // and moisturiser lists. Not "Real Barrier Cream" at all: "a real
        // barrier cream" is ordinary English with no punctuation in it.
        aliases: [
          "Real Barrier Extreme",
          "Real Barrier Watery Hyal",
          "Real Barrier Aqua Soothing",
          "Real Barrier Cicarelief",
          "Real Barrier Control-T",
        ],
        confidence: "verified",
      },
      // Atopalm, Real Barrier and Zeroid are named as NeoPharm's own cosmetics brands in its H1 2026
      // half-year report. It also names 더마비 and 티엘스, left out until a Latin name is verified.
      { brand: "Atopalm", brandKo: "아토팜", confidence: "verified" },
      { brand: "Zeroid", brandKo: "제로이드", confidence: "verified" },
    ],
  },
  {
    id: "its-hanbul",
    nameKo: "잇츠한불 주식회사",
    nameEn: "It's Hanbul",
    ticker: "226320.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // H1 2026 반기보고서 (KRX KIND copy acptno 20260814002051) — history, brands, NeoPharm; holders re-read
    // in the Q3 2026 quarterly report (분기보고서).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002606",
    revenueNote:
      "KOSPI since 2015-12-28, listed as It's Skin (잇츠스킨), which absorbed its own parent 한불화장품 " +
      "(merger effective 2017-05-01) and took the name 잇츠한불. Consolidates NeoPharm 092730.KQ (see that " +
      "row). Founder family control: 임병철 35.25%, family group 61.59% at 2026-09-30.",
    reviewBy: "2027-06-30",
    brands: [
      {
        brand: "It's Skin", brandKo: "잇츠스킨",
        // Normalised, the name is the English phrase "its skin" (an apostrophe
        // is dropped, so "it's skin" is too). The Beyond/Real Barrier rule;
        // no attribution in 74 banked days. 잇츠스킨 stays a key.
        neverMatch: ["It's Skin"],
        confidence: "verified",
      },
    ],
  },
  {
    id: "outin-futures",
    nameKo: "주식회사 아우딘퓨쳐스",
    nameEn: "Outin Futures",
    ticker: "227610.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // H1 2026 반기보고서 (KRX KIND copy acptno 20260814000609) — own-brand list, listing date, holder;
    // the holder re-read in the Q3 2026 quarterly report (분기보고서).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814000971",
    revenueNote:
      "KOSDAQ since 2017-07-12. A cosmetics ODM that also owns its brands in-house: the H1 2026 half-year " +
      "report (반기보고서) lists NEOGEN DERMALOGY (네오젠 더마로지), launched as NEOGEN in 2009, among its own " +
      "brands (자사 브랜드), with no separate brand entity. Largest holder 나종국, 14.64% at 2026-09-30. A 2:1 " +
      "share consolidation took effect 2026-05-07, so earlier per-share figures are on the old basis.",
    reviewBy: "2027-06-30",
    brands: [{ brand: "Neogen Dermalogy", brandKo: "네오젠 더마로지", aliases: ["Neogen"], confidence: "verified" }],
  },
  {
    id: "aekyung",
    nameKo: "애경산업 주식회사",
    nameEn: "Aekyung Industrial",
    ticker: "018250.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // H1 2026 반기보고서 [기재정정] — brands and holders; the change of control is the 최대주주변경
    // filing of 2026-03-26 (KRX KIND acptno 20260326002354).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814004155",
    channelNote:
      "LUNA cannot be counted either way — its name is "
      + "declared unmatchable (FOREO's device carries the same word), so the shelf is blind to it by "
      + "design rather than reporting an absence.",
    revenueNote:
      "KOSPI since 2018-03-22. Cosmetics (AGE20'S, LUNA) sits beside a large household/personal-care " +
      "business (2080, Kerasys), so cosmetics is only part of the P&L. CONTROL CHANGE — two dates, and " +
      "only the second one is the change: SPA signed 2025-10-21 for 16,672,578 shares (63.13%) with a 5% " +
      "deposit (₩23.5bn) paid that day, and control passing on 2026-03-26 (closing, per the 최대주주변경 " +
      "filing of that date) to 뷰티라이프원(유) + 태광산업 at 31.56% each on a revised ₩444.2bn consideration. The Oct 2025 date that circulates is the signing, not " +
      "the transfer; dating a change of control to a signature is how a date-keyed lookup ends up " +
      "attributing a quarter to the wrong owner.",
    reviewBy: "2027-06-30",
    brands: [
      { brand: "AGE 20's", brandKo: "에이지투웨니스", aliases: ["AGE20'S"], confidence: "verified" },
      {
        brand: "LUNA",
        brandKo: "루나",
        // BOTH forms are unmatchable, for the same reason in two scripts.
        // "FOREO LUNA 4 Facial Cleansing Brush" is one of the best-selling
        // beauty devices on every Western ladder this board reads, and 루나 /
        // ルナ is simply "Luna" in Korean and Japanese. The line is recorded
        // because Aekyung really does own it; it will not attribute, and a
        // wrong ticker on a Swedish device is far worse than a blank.
        neverMatch: ["LUNA", "루나"],
        confidence: "verified",
      },
    ],
  },
  {
    id: "estee-lauder",
    nameKo: "에스티 로더",
    nameEn: "The Estée Lauder Companies",
    ticker: "EL",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // The 10-Q for the quarter to 2026-09-30 (filed 2026-11-02); the FY2026 10-K is el-20260630.htm.
    source: "https://www.sec.gov/Archives/edgar/data/1001250/000100125026000060/el-20260930.htm",
    revenueNote:
      "A US-LISTED expression of a Korean brand, and the only one in this map. Estée Lauder owns 100% " +
      "of Have & Be Co., Dr.Jart+'s owner, having taken a minority stake first and bought the rest. " +
      "Dr.Jart+ is a rounding error in EL's P&L, so this is a coverage row, not a trade. SHOPPED AND " +
      "WITHDRAWN, NOT SOLD — recorded because the January-to-May 2026 reporting reads like a live " +
      "divestiture and is not: EL hired Evercore and J.P. Morgan in Jan 2026, unbundled Dr.Jart+ from the " +
      "Too Faced / Smashbox package by May and took final bids, then pulled all three off the market in a " +
      "2026-07-13 CEO memo after bids came in short, choosing to restructure instead. EL never announced " +
      "a sale and declined to comment throughout. OWNERSHIP IS UNCHANGED: the FY2026 10-K (FYE " +
      "2026-06-30) carries Dr.Jart+ as a portfolio brand with no held-for-sale or discontinued-operations " +
      "classification, and the 2026-08-19 results release lists it in the portfolio. It was kept because " +
      "the bids were short, not because EL called it core, so each 10-Q is re-read for a held-for-sale " +
      "classification; the 10-Q for the quarter to 2026-09-30 (filed 2026-11-02) carries none.",
    reviewBy: "2027-02-28",
    brands: [{ brand: "Dr.Jart+", brandKo: "닥터자르트", aliases: ["Dr Jart", "DrJart"], confidence: "verified" }],
  },
  {
    id: "wonik",
    nameKo: "주식회사 원익",
    nameEn: "Wonik Corp",
    ticker: "032940.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    channelNote: "Whether Amazon is a channel for Cell Fusion C is not established.",
    // Q3 2026 분기보고서 (filed 2026-11-16) — the CMS Lab stake at 2026-09-30; the H1 2026 report
    // (DART 20260814002865) gives the first-acquisition date and CMS Lab's H1 revenue.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001220",
    revenueNote:
      "KOSDAQ since 1997-07-18. Cosmetics reaches this ticker through subsidiary CMS Lab (씨엠에스랩), which " +
      "owns the Cell Fusion C brand — so the chain is brand → CMS Lab → Wonik, not brand → Wonik. Wonik " +
      "holds 90.47% of CMS Lab at 2026-09-30 (90.65% at 2025-12-31) and consolidates it (Q3 2026 quarterly " +
      "report, 분기보고서); first acquired 2015-07-31. CMS Lab's H1 2026 revenue was ₩49.8bn. The 97.41% " +
      "(2020 KOSDAQ technical-analysis report) and ~92% (secondaries) once quoted are superseded. This " +
      "entry REPLACES a Cell Fusion C " +
      "row that sat under 'Parent not established' — the map was rendering a listed name as unresolved.",
    reviewBy: "2027-06-30",
    brands: [
      {
        brand: "Cell Fusion C",
        brandKo: "셀퓨전씨",
        confidence: "verified",
        note: "Brand owned by subsidiary CMS Lab (CEO 이진수, BRN 206-86-32439), consolidated into Wonik.",
      },
    ],
  },
  {
    id: "cosmax-bti",
    nameKo: "코스맥스비티아이 주식회사",
    nameEn: "Cosmax BTI",
    ticker: "044820.KS",
    listed: true,
    tier: "conglomerate",
    confidence: "verified",
    channelMateriality: "not_applicable",
    channelNote: "The holdco of an ODM — two steps from the shelf. A customer's slot is not its revenue.",
    // H1 2026 반기보고서 (KRX KIND copy acptno 20260814001865) — history and the associate accounting;
    // the 27.23% and the equity method re-read in the Q3 2026 quarterly report (분기보고서). The H1 report was amended
    // on 2026-11-19 ([기재정정], rcpNo 20261119000220): checked 2026-11-21, it adds Cosmax BTI's own treasury-share
    // detail to I.4 (49,082 shares, 0.51%, unchanged) and attaches the treasury-share report; no stake, figure or
    // accounting in this entry changed.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002427",
    revenueNote:
      "The HOLDCO above Cosmax (192820.KS), and the pre-2014 Cosmax listing itself: KOSDAQ 2002, KOSPI " +
      "2006, it split off the operating company on 2014-03-01 and renamed itself Cosmax BTI, while the new " +
      "company took the Cosmax name and ticker 192820. So a 'Cosmax' price series before April 2014 is " +
      "044820's. It holds 27.23% of Cosmax (ex-treasury) and EQUITY-ACCOUNTS it as an associate (H1 2026 " +
      "half-year report, 반기보고서, and the Q3 2026 report): Cosmax's revenue is not in this ticker's top line.",
    reviewBy: "2027-06-30",
    brands: [],
  },
  {
    id: "kolmar-holdings",
    nameKo: "콜마홀딩스 주식회사",
    nameEn: "Kolmar Holdings",
    ticker: "024720.KS",
    listed: true,
    tier: "conglomerate",
    confidence: "verified",
    channelMateriality: "not_applicable",
    channelNote: "The holdco of an ODM — two steps from the shelf.",
    // Kolmar Korea's 최대주주등소유주식변동신고서 (2026-10-30) — the stake; Kolmar Holdings' H1 2026
    // report (DART 20260814003720) — what it holds.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261030800288",
    revenueNote:
      "The HOLDCO. Renamed from 한국콜마홀딩스 — screen on 024720, not the name; the OPCO 161890 is STILL " +
      "한국콜마 and did NOT rename with it. Holds 26.31% of Kolmar Korea directly and 26.58% with related " +
      "parties (Kolmar Korea's largest-holder filing, 2026-10-30); stale vendor profiles still carry ~30.23%. DOES NOT hold HK inno.N or " +
      "Yonwoo — both sit under the OPCO, so 024720 reaches them only through its 26% of 161890.",
    reviewBy: "2027-06-30",
    brands: [],
  },
  {
    id: "englewood-lab",
    nameKo: "잉글우드랩 주식회사",
    nameEn: "Englewood Lab",
    ticker: "950140.KQ",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    channelMateriality: "not_applicable",
    channelNote: "ODM — a customer's Amazon slots are places in Amazon's ranking, not sales, and never this company's revenue.",
    parent: {
      companyId: "cosmecca",
      stakePct: 66.67,
      consolidated: true,
      from: "2018-06-08",
      confidence: "verified",
      note:
        "Cosmecca Korea has held CONTROL since June 2018, when it bought the founder's 34.7% — not since " +
        "the Mar 2026 tender, which only stepped an existing controlling stake up. The levels since: " +
        "34.7% (2018-06) → 39% → 50% (Feb 2025 tender) → 66.67% (Mar 2026 tender). Dating control to 2026 " +
        "would make eight years of this company's results read as independent when they consolidated into " +
        "a mapped ODM the whole time.",
    },
    revenueNote:
      "A KOSDAQ-listed contract manufacturer with US plants, now 66.67% held by Cosmecca Korea " +
      "(241710.KQ). Both are listed, so the same manufacturing is visible through two tickers — count " +
      "it once.",
    reviewBy: "2027-06-30",
    brands: [],
  },
  {
    id: "pumtech",
    nameKo: "펌텍코리아 주식회사",
    nameEn: "Pumtech Korea",
    ticker: "251970.KQ",
    listed: true,
    tier: "packaging",
    confidence: "verified",
    channelMateriality: "not_applicable",
    channelNote:
      "Packaging is two steps from the shelf and its customer list is not disclosed per brand, so no " +
      "slot on this board is evidence about this ticker. It is here for coverage of the tier.",
    revenueNote:
      "Primary packaging — pumps, tubes, airless containers — for Korean cosmetics brands. A SUPPLIER " +
      "ONLY in cosmetics: it owns no cosmetics brand (an 80%-held health-supplement subsidiary sells its " +
      "own supplement lines, ~1% of H1 2026 sales), and its customer mix is not disclosed brand by brand, so it carries no " +
      "read-through rows. First entry in the packaging tier, which was defined in the schema and empty.",
    reviewBy: "2027-06-30",
    brands: [],
  },
  {
    id: "cj-corp",
    nameKo: "씨제이 주식회사",
    nameEn: "CJ Corp",
    ticker: "001040.KS",
    listed: true,
    tier: "conglomerate",
    confidence: "verified",
    channelMateriality: "not_applicable",
    // CJ Olive Young's FY2025 연결감사보고서 (note 1.1) — the stake on both bases; CJ's H1 2026 report
    // (DART 20260814002852) carries the same 11,077,032 shares.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260327000349",
    channelNote:
      "A diversified group whose beauty exposure is one unlisted retail subsidiary; an Amazon slot says " +
      "nothing measurable about this ticker.",
    revenueNote:
      "Holds 51.15% of the unlisted CJ Olive Young's issued shares — 66.1% of those outstanding, since " +
      "Olive Young holds 22.58% as treasury (FY2025 audit; CJ's H1 2026 report) — Korea's dominant beauty retailer — the channel most " +
      "of the private brands on this board actually sell through. Food, logistics and entertainment " +
      "dominate the P&L, so treat this as the only listed door to Olive Young, not as a beauty name.",
    reviewBy: "2027-04-30",
    brands: [],
  },
  {
    id: "vitzrosys",
    nameKo: "비츠로시스",
    nameEn: "Vitzrosys",
    ticker: "054220.KQ",
    listed: true,
    tier: "distributor",
    confidence: "verified",
    channelMateriality: "not_applicable",
    channelNote:
      "Its 18.91% equity stake is in PFD the company, not in one brand, so it moves with all three PFD " +
      "brands, though only through the stake's fair value rather than revenue.",
    // FY2025 사업보고서 (filed 2026-03-16) — the 18.91% and no equity-method investee; the H1 2026 and
    // Q3 2026 reports carry the same.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260316001630",
    revenueNote:
      "Primarily a power-systems and IT company; cosmetics is a diversification, not the business. Acquired " +
      "18.91% of PFD for ₩8.0bn (completed 2024-12-11, disclosed 2024-12-12) — a MINORITY stake, neither " +
      "consolidated nor equity-accounted: its FY2025 annual and 2026 interim reports book no equity-method " +
      "investee and carry unlisted shares at fair value through profit or loss, so PFD's revenue never " +
      "enters 054220's top line and the stake moves its P&L only through fair-value changes. Its own " +
      "cosmetics business had no sales by FY2025 (a six-person team preparing Indonesian certification).",
    reviewBy: "2027-03-31",
    brands: [],
  },

  // ═══ UNLISTED BRAND OWNERS ═══════════════════════════════════════════════
  {
    id: "loccitane",
    nameKo: "록시땅 그룹",
    nameEn: "L'Occitane Group",
    listed: false,
    ipoStatus: "delisted — taken private\u00a02024-10",
    ipoState: "blocked",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "minor",
    channelNote:
      "Erborian's Amazon channel is real, but it is one Korean-founded line inside a multi-brand French " +
      "group whose other names dwarf it; materiality is a question about the channel, not about " +
      "tradability. Separately, there is nothing to trade: the group went private off HKEX in October 2024.",
    source: "https://group.loccitane.com/group/who-we-are",
    revenueNote:
      "KOREAN-FOUNDED, FOREIGN-OWNED — the reason Erborian kept surfacing in the unmapped queue. L'Occitane " +
      "bought 50.14% of Erborian's operating entity Symbiose Cosmetics France S.A.S. in Jul 2012, rising to " +
      "~63% after a reserved capital increase; founders Katalin Berenyi and Hojung Lee retained the rest and " +
      "no later buyout is established. EFFECTIVE DATING: the group traded as 0973.HK until Reinold Geiger's " +
      "HK$34/share take-private, completed 2024-10-15 with shares withdrawn 2024-10-16 (Blackstone and " +
      "Goldman Sachs Alternatives financing). So Erborian's expression was 'diluted' via 0973.HK up to that " +
      "date and 'none_private' after it.",
    reviewBy: "2027-06-30",
    brands: [
      {
        brand: "Erborian",
        confidence: "verified",
        from: "2012-07-01",
        note: "Korean-inspired French house.",
      },
    ],
  },
  {
    id: "pfd",
    nameKo: "주식회사 피에프디",
    nameEn: "PFD Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "material",
    // "So the shelf weighs more for it" (to 2026-10-22) read the board's slots as a lens on the company: the note speaks of the channel.
    channelNote: "A small company whose main brand, Mizon, sells abroad with Amazon among its shelves, so Amazon matters more to it than to a large group.",
    source: "https://mizon.pfdbrand.com/about-us",
    // Figures and holders: the FY2025 감사보고서 (오성회계법인, DART 20260403000128); the ₩27.3bn year is
    // FY2023, read off the FY2024 audit's comparative (DART 20250408003114).
    revenueNote:
      "Small: FY2025 revenue ₩31.5bn with ₩1.70bn OP (FY2024 ₩24.9bn, an operating loss; FY2023 ₩27.3bn, " +
      "₩2.99bn OP), standalone K-GAAP audits. Holders at 2025-12-31: the CEO (남궁광) 36.7%, Vitzrosys 18.9%, " +
      "others 44.4%. It absorbed its 100% subsidiary Village 11 Factory ((주)빌라쥬11팩토리) on 2024-11-18. " +
      "UNIT TRAP — several English summaries render the FY2023 revenue in Korean, '273억원', as '273 " +
      "billion won', a 100x error, the same shape this map already flags on " +
      "Craver. PFD was founded 2015 and holds the Mizon trademark; the brand itself dates to 2007, so PFD " +
      "is not its originator and the acquisition date is not established.",
    reviewBy: "2027-06-30",
    brands: [
      { brand: "Mizon", brandKo: "미즈온", confidence: "verified" },
      { brand: "VILLAGE 11 FACTORY", confidence: "likely" },
      { brand: "STEBLANC", confidence: "likely" },
    ],
    readThrough: [
      {
        companyId: "vitzrosys",
        relation: "equity_stake",
        stakePct: 18.91,
        consolidated: false,
        from: "2024-12-11",
        // NOT scoped to a brand, and that is the point. `brands` narrows a
        // DISCLOSURE — Kolmar manufacturing one Beauty of Joseon SKU. An
        // equity stake is held in the ISSUER, so it covers VILLAGE 11 FACTORY
        // and STEBLANC exactly as much as Mizon. Scoping it here would have
        // hidden two thirds of the exposure it actually carries.
        confidence: "verified",
        disclosed: true,
        disclosedIn: "Vitzrosys disclosure 2024-12-12",
        note:
          "A MINORITY stake, neither consolidated nor equity-accounted (FY2025 annual report): PFD revenue " +
          "does not enter 054220's top line, and the stake moves its P&L only at fair value.",
      },
    ],
  },
  {
    id: "arencia",
    nameKo: "주식회사 아렌시아",
    nameEn: "Arencia Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "material",
    channelNote: "A single-brand company that sells abroad, with Amazon among its shelves.",
    source: "https://arencia.com/",
    // "RUNS ITS OWN PLANT ('Fresh House')" WAS FALSE, and it was the reason
    // this row carried no read-through. On all 19 product pages checked on
    // 2026-09-30, (주)아렌시아 is only the 화장품책임판매업자 (responsible
    // seller); the 화장품제조업자 line — mandatory under 화장품법 — names five
    // outside makers. No primary source for 'Fresh House' was found.
    revenueNote:
      "ASSET-LIGHT: Arencia owns the brand and uses several contract manufacturers — it does NOT run its " +
      "own plant. Every product label checked (19 pages on arencia.com, 2026-09-30) names Arencia only as " +
      "the responsible seller (화장품책임판매업자) and an outside maker (화장품제조업자): an unlisted OEM/ODM " +
      "with a Pyeongtaek plant (주식회사 미누스토리) for the rice-mochi cleansers (떡솝), the Holy Hyssop " +
      "line and the Vitamin C and Retinal booster shots; TONYMOLY's subsidiary Megacos (메가코스) for the " +
      "NAD+ and TXA booster shots; Cosmecca Korea for PDRN, Eraser, Vitamin C cream and masks; Kolmar " +
      "Korea for the Eraser Soothing Cream; and another unlisted maker (주식회사 이미인) for the Vitamin C " +
      "patch. So the listed read-throughs below are per product, not brand-wide, and the best-known " +
      "cleansers reach no ticker. Single-brand Korean company, founded 2017-03-28, rep. Lim Joo-hyun, biz " +
      "reg 797-81-00501, Gangnam-gu, Seoul. Shareholding structure is UNRESOLVED rather than " +
      "confirmed-independent — no funding round, listed holder or acquisition found, which is not the same " +
      "as knowing there are none.",
    reviewBy: "2027-06-30",
    brands: [{ brand: "Arencia", brandKo: "아렌시아", confidence: "verified" }],
    // Scoped to the named products: `skus` is printed by the panel, and the
    // bridge scopes by brand only, so without it one disclosed SKU would read
    // as "makes Arencia". None is exclusive.
    readThrough: [
      {
        // Filed by the MANUFACTURER, which is why this one is `verified`. The
        // FY2025 사업보고서's OEM/ODM table does not name Arencia (its lines
        // there are Anua and medicube); the Q1 2026 분기보고서 does, so the
        // filed relation dates from 2026.
        companyId: "tonymoly", relation: "odm", confidence: "verified", disclosed: true,
        brands: ["Arencia"], skus: ["NAD+ Booster Shot", "TXA Booster Shot", "Red Smoothie Lotion"],
        from: "2026-01-01",
        disclosedIn:
          "TONYMOLY H1 2026 half-year report (반기보고서) and Q1 2026 quarterly report (분기보고서), OEM/ODM " +
          "product table",
        source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003383",
        note:
          "Made by Megacos (메가코스), TONYMOLY's 100% manufacturing subsidiary. TONYMOLY's H1 2026 " +
          "half-year report lists the Arencia NAD+ Booster Shot among its OEM/ODM products and its Q1 2026 " +
          "report the Red Smoothie Lotion; the filing does not split OEM from ODM. Arencia's own labels name " +
          "Megacos as maker of the NAD+ and TXA Booster Shots. TONYMOLY's FY2025 annual report (사업보고서) " +
          "does not name Arencia, so the filed relation starts in 2026. Manufacturing margin on these SKUs " +
          "only, never ownership, and not exclusive.",
      },
      {
        // Disclosed by the BRAND OWNER's statutory label, not in Cosmecca's
        // own filings — so `likely`, not `verified`.
        companyId: "cosmecca", relation: "odm", confidence: "likely", disclosed: true,
        brands: ["Arencia"],
        skus: ["PDRN Booster Shot", "Eraser Shot booster and exfoliator", "Vitamin C cream and gel cream", "masks"],
        disclosedIn: "Arencia's statutory product labels (Cosmetics Act maker line, 화장품법), arencia.com, read 2026-09-30",
        source: "https://arencia.com/product/detail.html?product_no=200",
        note:
          "Arencia's labels name Cosmecca Korea ((주)코스메카코리아) as maker of these products. Cosmecca's own " +
          "filings do not name Arencia, so this is the brand owner's disclosure, not the manufacturer's. The " +
          "start date is not established: the labels were read on 2026-09-30.",
      },
      {
        companyId: "kolmar-korea", relation: "odm", confidence: "likely", disclosed: true,
        brands: ["Arencia"], skus: ["Eraser Soothing Cream"],
        disclosedIn: "Arencia's statutory product label (Cosmetics Act maker line, 화장품법), arencia.com, read 2026-09-30",
        source: "https://arencia.com/product/detail.html?product_no=208",
        note:
          "Arencia's label names Kolmar Korea (한국콜마) as maker of the Eraser Soothing Cream. Kolmar's own " +
          "filings do not name Arencia; one product, start date not established (label read 2026-09-30).",
      },
    ],
  },
  {
    id: "boosters",
    nameKo: "주식회사 부스터스",
    nameEn: "Boosters Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // WAS 'minor', on "too new to read as more than a debut" (Sept 2026). That
    // premise has lapsed — by 2026-10-11 EQQUALBERRY had held a US Facial skin
    // care slot on all 22 banked days — and choosing a new value is a human judgement
    // nobody has made yet, so the honest default stands until then (as for
    // Able C&C).
    channelMateriality: "unassessed",
    source: "https://eqqualberry.com/",
    revenueNote:
      "Korean brand aggregator founded Jul 2019, CEO Choi Yun-ho, biz reg 182-88-01269. ₩12bn Series A " +
      "closed Jan 2022 — all financial investors, no listed strategic, so there is NO equity read-through " +
      "to map. NAME COLLISION: do not confuse with 부스터즈 Boosterz, a consolidated subsidiary of FSN " +
      "(214270.KQ) — a different company one Korean character away, also in brand commerce. FY2025 " +
      "revenue ₩152.7bn (FY2024 ₩72.8bn), OP ₩25.5bn (₩9.1bn), standalone K-GAAP audit (회계법인마일스톤, " +
      "DART 20260327000280); at 2025-12-31 the CEO (최윤호) held 59.84% on a voting basis that leaves out " +
      "treasury shares, the 에스앤에스-넥스트커머스 1호 조합 13.45% (voting RCPS) and others 26.71%.",
    reviewBy: "2027-06-30",
    brands: [{ brand: "EQQUALBERRY", confidence: "verified" }],
  },
  {
    id: "living-earth",
    nameKo: "리빙어스",
    nameEn: "Living Earth LLC",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "likely",
    channelMateriality: "material",
    channelNote: "Amazon is the primary channel for its one brand, JIYU.",
    source: "https://jiyuskin.com/policies/terms-of-service",
    revenueNote:
      "Missouri-registered and Missouri-governed, with a Seoul Gangnam operating address; named as the store " +
      "operator on jiyuskin.com and as registrant of the JIYU US trademark (filed 2025-04, registered " +
      "2025-12). The corporate structure behind it — whether a Korean affiliate sits at the Seoul address, " +
      "and who holds Living Earth LLC — is UNRESOLVED, so the parent link stops here.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "JIYU", confidence: "likely" }],
  },
  {
    id: "cj-olive-young",
    nameKo: "씨제이올리브영 주식회사",
    nameEn: "CJ Olive Young",
    listed: false,
    // Deliberately worded to avoid "filed" / "preparing" / "announced": the
    // bridge keyword-sniffs those to decide the IPO-PENDING chip, and this is
    // a blocked path, not a live one.
    ipoStatus: "listing path blocked by dual-listing rules; merger into CJ Corp is the expected route",
    ipoState: "blocked",
    tier: "retailer",
    confidence: "verified",
    channelMateriality: "not_applicable",
    // Until 2026-10-21 the note said "which is exactly why the Amazon shelf cannot see it": true while no slot was
    // attributed, false once BIOHEAL BOH's Japanese name (below) put its house brand on Amazon Japan's lists. The
    // label stays 'not this channel', and the note words it as a judgement ("judged not to be", and the house brands' slots a concession, not the reason, after "though"; the profile and the chip mark every
    // note "a declared judgement", as the Reference words channel materiality), with no shelf fact by hand: the profile reads where its
    // brands held a slot live (shelfPresence.ts). "Mainly through its own stores and online mall": its own app and site sell
    // too, and its house brands also reach third-party marketplaces (BIOHEAL BOH's official Qoo10 store, below; 16 JP
    // slot-days on Amazon.co.jp to 21 Oct), so "Its business is its own stores and online mall" (to 2026-10-22) overstated it.
    channelNote:
      "Korea's dominant beauty retailer and the channel most private brands on this board sell " +
      "through. Its business runs mainly through its own stores and online mall. Amazon is judged not to be a channel the retailer relies on, " +
      "though its house brands can hold Amazon slots — places in Amazon's ranking, not sales. Here so the " +
      "retail tier is not left empty.",
    source: "https://corp.oliveyoung.com/ko/business/brand",
    revenueNote:
      "Unlisted; 51.15% held by CJ Corp (001040.KS) — 66.1% of the shares outstanding, Olive Young holding " +
      "22.58% as treasury — which is the only listed door to it. Its private " +
      "labels are house brands of the retailer, not third-party brands it merely stocks.",
    reviewBy: "2027-04-30",
    parent: {
      companyId: "cj-corp",
      stakePct: 51.15,
      consolidated: true,
      confidence: "verified",
      // Olive Young's FY2025 연결감사보고서, note 1.1.
      source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260327000349",
      note:
        "CJ Corp consolidates Olive Young, so 100% of its revenue reaches the group top line. CJ Corp holds " +
        "51.15% of the issued shares, 66.1% of those outstanding: Olive Young holds 22.58% as treasury " +
        "(FY2025 audit note 1.1).",
    },
    brands: [
      // brandJa: the brand's own Japanese name — CJ OLIVE YOUNG Japan's press releases (PR TIMES) and its official Qoo10 store
      // write "BIOHEAL BOH（バイオヒールボ）". Added 2026-10-21 for a REAL miss: Amazon.co.jp B0D82F2CXR is titled
      // "バイオヒールボ(BOH)プロバイオダーム 3Dリフティング クリーム…" — the brand only in katakana, the Latin "(BOH)" three letters
      // and no key — so 16 JP slot-days (all 11 Facial skin care reads to 21 Oct, #7 on the latest) went uncounted.
      // Checked over every banked title (1,973 kb_asin + 149 earlier kb_asin_obs versions): 1 gained, 0 lost, 0 moved,
      // and バイオヒール appears in no other title. NOT added: "BOH" (three letters, an ordinary token elsewhere — Italian
      // "boh", "back of house") and bare バイオヒール ("bio-heal", generic; and it cannot fire inside the joined name).
      { brand: "BIOHEAL BOH", brandKo: "바이오힐보", brandJa: "バイオヒールボ", confidence: "verified" },
      { brand: "Bring Green", brandKo: "브링그린", confidence: "likely" },
      { brand: "Wakemake", brandKo: "웨이크메이크", confidence: "likely" },
    ],
  },
  {
    id: "memebox",
    nameKo: "주식회사 미미박스",
    nameEn: "MEMEBOX Inc.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "material",
    channelNote: "Amazon and US mass retail are NOONI's route to market.",
    source: "https://tnnews.co.kr/archives/292976",
    revenueNote:
      "Korean brand builder, CEO 하형석; NOONI is an in-house brand with no separate entity or disclosed " +
      "stake. This entry REPLACES a NOONI row under 'Parent not established'. No IPO status is recorded: a " +
      "reported Samsung Securities mandate could not be confirmed from any reachable source, and an " +
      "unverified 'preparing' here would flip the board's chip to IPO PENDING.",
    reviewBy: "2027-06-30",
    brands: [
      { brand: "NOONI", brandKo: "누니", confidence: "verified" },
      { brand: "I'M MEME", brandKo: "아임미미", confidence: "likely" },
      { brand: "Pony Effect", brandKo: "포니이펙트", confidence: "likely" },
      { brand: "Kaja", confidence: "likely" },
    ],
  },
  {
    id: "house-of-hur-korea",
    nameKo: "주식회사 하우스오브허코리아",
    nameEn: "House of Hur Korea",
    listed: false,
    // Its OWN state. The brand still reads IPO PENDING on the board, inherited
    // through the parent link with `pendingVia` naming Goodai — the filing is
    // Goodai's, and this row must not claim one.
    ipoStatus: "no known plan of its own — its parent Goodai Global is the listing candidate",
    ipoState: "none",
    tier: "brand_owner",
    // Was `likely` and described as a JOINT VENTURE. Goodai's audits show a
    // consolidated subsidiary; the brand-to-entity link is the brand site's own
    // seller of record (houseofhur.co.kr footer) plus Goodai listing the brand
    // as its own. This entry replaced a House of Hur row under 'Parent not
    // established'.
    confidence: "verified",
    channelMateriality: "unassessed",
    // Goodai's FY2025 연결감사보고서 (삼덕회계법인, filed 2026-04-13): note 1.2
    // subsidiary table, note 42 (the acquisition), the subsidiary summary and
    // the goodwill table.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260413002204",
    revenueNote:
      "A CONSOLIDATED GOODAI SUBSIDIARY, NOT A JOINT VENTURE: Goodai Global holds 70.45% (end-2024 and " +
      "end-2025), up from 60.61% after an extra ~₩1.0bn went in during FY2024; who holds the other 29.55% " +
      "is not disclosed. LOSS-MAKING: FY2025 revenue ₩6.06bn, net loss ₩4.0bn, equity −₩3.57bn; the " +
      "₩58m goodwill is fully impaired and Goodai's standalone books wrote the stake from ₩1.40bn to zero " +
      "(FY2025 audits). The brand sits in this row, not in Goodai's brand list, because it has its own " +
      "entity; the parent link carries it into Goodai, so its slots read IPO PENDING via Goodai. The " +
      "houseofhur.co.kr footer names this company at Eonju-ro 541 (언주로 541), the building of Goodai's " +
      "head office. THE FOUNDER IS KOREAN: Sunnydahye (써니다혜, 허다혜) is a Korean creator raised in " +
      "Indonesia from age four, and the brand carries her own surname, Hur (허). The 'Indonesian " +
      "influencer' shorthand in Korean press describes her market, not her nationality — and Goodai's " +
      "stated rationale was her existing Indonesian infrastructure (기존 인도네시아 인프라), which only " +
      "makes sense once the two are kept apart. She stayed on as creative director.",
    parent: {
      companyId: "goodai-global",
      // NO `stakePct`, on the Craver precedent: the holding CHANGED inside the
      // link's life (60.61% → 70.45% during FY2024), and one number stamped on
      // a link dated 2022 would assert the later level on the earlier days.
      // What the link asserts is control from that date, which is true; the
      // levels live in the note.
      consolidated: true,
      // NOT 2023-01-01. The FY2025 audit's "deemed acquired at the start of the
      // prior-prior year" is Goodai's first-year K-IFRS convention (K-IFRS
      // 1101), not the deal. The FY2023 standalone audit already shows 60.6%
      // held as a subsidiary at 2022-12-31, and Goodai's history page gives
      // '2022.01 하우스오브허 인수'. The month is the company's; the first of it
      // is the brand era's own convention. Dating the link 2023 would read the
      // 2022 days as private.
      from: "2022-01-01",
      confidence: "verified",
      source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260413002204",
      note:
        "Goodai holds 70.45% at end-2024 and end-2025, 60.61% before that (FY2025 consolidated audit note " +
        "1.2; the FY2024 audit misprints the name as 'House of Korea', 하우스오브코리아). Control dates " +
        "from the January 2022 acquisition on Goodai's own history page ('House of Hur acquisition', " +
        "하우스오브허 인수): the FY2023 " +
        "standalone audit shows 80,000 shares (60.6%, ₩400m) held as a subsidiary at 2022-12-31, left out " +
        "of consolidation only under the small-company exemption. The FY2025 audit's 'deemed acquisition " +
        "2023-01-01' is an accounting convention from Goodai's first K-IFRS year, not the deal date. The " +
        "stake rose to 70.45% through an extra ~₩1.0bn investment during FY2024. Consolidated: 100% of its " +
        "revenue (₩6.06bn in FY2025) is in Goodai's top line.",
    },
    reviewBy: "2027-01-31",
    brands: [{ brand: "House of Hur", brandJa: "ハウスオブハー", confidence: "verified", from: "2022-01-01" }],
  },
  {
    id: "lnp-cosmetic",
    nameKo: "주식회사 엘앤피코스메틱",
    nameEn: "L&P Cosmetic",
    listed: false,
    ipoStatus: "no known plan — IPO on hold",
    ipoState: "blocked",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    // L&P's FY2025 연결감사보고서 (삼일회계법인, filed 2026-04-20): note 34 (the
    // Manyo sale), the FVOCI table (its stake in the buyer), FY2025 figures.
    // Replaces a press source and the FY2023 figures it carried.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260420000465",
    // "SOLD OUT IN 2025" WAS HALF TRUE. The direct stake went; ₩70.0bn came
    // straight back in, one level up. And "NOT a read-through today" was the
    // wrong frame altogether: a read-through runs from a LISTED company down to
    // a private brand owner (types.ts), and L&P's interest runs the other way
    // — a private company owning part of listed Manyo. Mediheal never read
    // through to 439090 on any basis, before or after the sale.
    revenueNote:
      "SOLD CONTROL OF MANYO FACTORY (439090.KQ), NOT ITS WHOLE INTEREST: on 2025-04-30 L&P sold its " +
      "entire direct 51.87% (8,494,598 shares) for ₩190.0bn cash, booking a ₩123.9bn gain, and put " +
      "₩70.0bn into the buyer, K-Beauty Holdings (케이뷰티홀딩스 유한회사), for 36.63% of it — ~19% " +
      "look-through at closing (0.3663 × 0.5187). L&P carries that as a financial asset at fair value " +
      "(FVOCI; cost ₩70.0bn, ₩51.8bn at 2025-12-31 on a net-asset basis), not as an associate, so it " +
      "reports no significant influence over Manyo; its current share of the vehicle is not disclosed. " +
      "This is a private company holding part of a listed one, the opposite direction to a read-through: " +
      "Mediheal never reached 439090 on any basis. Unlisted 'beauty unicorn'; Mediheal is its flagship. " +
      "FY2025 consolidated revenue ₩363.1bn, OP ₩8.4bn (FY2024 ₩388.0bn, ₩26.8bn) — including Manyo for " +
      "January to April only, so FY2026 loses four months of it.",
    reviewBy: "2027-06-30",
    brands: [{ brand: "Mediheal", brandKo: "메디힐", brandJa: "メディヒール", confidence: "verified" }],
  },
  {
    id: "rael",
    nameKo: "라엘",
    nameEn: "Rael Inc.",
    listed: false,
    ipoStatus: "PE-owned — TowerBrook majority since 2026-08",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "material",
    channelNote: "A direct-to-Amazon brand.",
    source: "https://www.getrael.com/",
    revenueNote:
      "US-DOMICILED, NOT A KOREAN ISSUER — mapped so the queue stops re-surfacing it, and flagged so nobody " +
      "reads its slots as Korean corporate exposure. Founded 2017 in Los Angeles by three Korean-American " +
      "women (Yanghee Paik, Aness An, Binna Won), with a Seoul product/R&D office and Korean contract " +
      "manufacturing. CONTROL CHANGED 2026-08-24: TowerBrook Capital Partners bought a majority including " +
      "control at a reported ~₩400bn (Korean press; TowerBrook's own release calls it a strategic " +
      "investment and gives no terms), with early holders such as Spigen Korea selling out; Yanghee Paik " +
      "remains CEO. Still no listed " +
      "parent and no Korean issuer.",
    reviewBy: "2027-06-30",
    brands: [{ brand: "Rael", brandKo: "라엘", confidence: "verified", from: "2017-01-01" }],
  },
  {
    id: "goodai-global",
    nameKo: "주식회사 구다이글로벌",
    nameEn: "GOODAI GLOBAL INC.",
    listed: false,
    ipoStatus: "IPO filed — KOSPI preliminary listing review filed 2026-11-13",
    ipoState: "pending",
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    // The FY2025 연결감사보고서 (삼덕회계법인, filed 2026-04-13) — the primary
    // record for every stake and consolidation date below. The company page
    // this row used to cite now answers only on www.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260413002204",
    // "Founder 96.4%" ALONE MISLEADS: ₩800bn of private CBs convert into
    // ~13,556 new shares against 61,000 issued, so ~79% fully diluted, and
    // their holders can demand early redemption if a qualified listing does
    // not happen — which is also what makes the IPO timeline a pressure point.
    // The duplicate-listing risk is REPORTED, with press on both sides, so it
    // is stated as a risk, not as the cause of a slip.
    revenueNote:
      "English legal name is GOODAI — 'Gudai' fails entity matching. KOSPI IPO with Mirae Asset (lead), " +
      "NH, Citi and Morgan Stanley. It filed for the KOSPI preliminary listing review on 2026-11-13 (KRX " +
      "KIND; Mirae Asset named as the listing sponsor), after a September target lapsed; press targets a " +
      "listing in early 2027. The press reports a KRX duplicate-listing (중복상장) concern over Craver " +
      "Holdings' planned Tokyo listing (thebell 2026-07-23) — a reported risk, not a filed cause. FY2025 consolidated revenue ₩1.4718tn (OP ₩273.4bn) vs ₩373.1bn (unaudited " +
      "K-IFRS comparative) — overwhelmingly M&A consolidation (Craver from 2024-11-30, TIRTIR 2025-03-31, " +
      "Round Lab and Skinfood 2025-08-31), NOT organic. The founder (천주혁) holds 96.4% of the 61,000 issued " +
      "shares (FY2025 audit), BUT ₩800bn of private CBs issued 2025-08-21 (to 코리아뷰티 유한회사, a limited " +
      "company the audit names in Korean only, + 6 holders) " +
      "convert at ₩59.0m/share, refixable down to the IPO price — ~13,556 new shares, ~79% for the " +
      "founder fully diluted — and holders can demand early redemption if a qualified listing is not " +
      "completed.",
    reviewBy: "2027-01-31",
    channelMateriality: "material",
    channelNote:
      "Its brands, Beauty of Joseon and TIRTIR among them, sell abroad with Amazon among their shelves.",
    brands: [
      { brand: "Beauty of Joseon", brandJa: "ビューティーオブジョソン", brandKo: "조선미녀", aliases: ["beautyofjoseon"], confidence: "verified" },
      {
        // `from` IS THE DEEMED ACQUISITION DATE (간주취득일) in the FY2025 audit,
        // 2025-03-31 — not the first of the month, which credited March to
        // Goodai when Q1 2025 was not consolidated.
        //
        // BOTH 75% AND 100% ARE TRUE, which is why this is no longer
        // `uncertain`: Goodai HOLDS 75% of the shares, and a shareholder
        // agreement over the remainder sets its CONTROLLING interest at 100%,
        // so no minority interest is booked. `stakePct` carries the 75% held;
        // economically the remaining 25% is a contracted, deferred purchase.
        // That reading of the field is a judgement, recorded here so a future
        // edit changes it on purpose rather than by accident.
        brand: "TIRTIR", brandJa: "ティルティル", brandKo: "티르티르", stakePct: 75, consolidated: true, from: "2025-03-31",
        confidence: "verified",
        note:
          "TWO transactions. First: signed Apr 2024, closed Aug 2024 (company history), 50.00% held as a " +
          "JOINTLY-CONTROLLED entity (equity method), so ZERO TIRTIR revenue in Goodai FY2024. Second: " +
          "control from 2025-03-31 for ₩558.3bn — ₩300.0bn cash plus ₩258.3bn cash 'including an unpaid " +
          "portion', with a ₩150bn Citi deposit pledged to secure payment for the remaining stake. BOTH 75% " +
          "AND 100% ARE RIGHT: Goodai HOLDS 75% of the shares, but the shareholder agreement over the " +
          "remainder sets its controlling interest at 100%, so no minority interest is booked (FY2025 audit " +
          "1.2 (*14)).",
      },
      {
        // No stakePct: wholly owned through a two-level chain (the field is
        // for a stake that is not whole). `from` is the audit's deemed
        // acquisition date; without one, Round Lab read as Goodai's before the
        // deal existed.
        brand: "Round Lab", brandJa: "ラウンドラボ", brandKo: "라운드랩", consolidated: true, from: "2025-08-31",
        confidence: "verified",
        note:
          "via Seorin Holdings SPC (서린홀딩스특수목적㈜) 100% → Seorin Company (서린컴퍼니) 100% (FY2025 " +
          "audit); deemed acquired 2025-08-31 for " +
          "₩623.0bn; Dokdo Toner",
      },
      {
        // CONTROL IS NOT ECONOMICS, the Craver trap again: 99.95% of the
        // common, but a fund's voting RCPS co-funded the deal (~6:4 per
        // press), so Goodai's economic share is lower until its call over them
        // is exercised. The RCPS sit in liabilities, so no NCI shows either.
        brand: "Skinfood", brandKo: "스킨푸드", stakePct: 99.95, consolidated: true, from: "2025-08-31",
        confidence: "verified",
        note:
          "Held through Sparkle Bidco (㈜스파클비드코), whose common shares Goodai owns 100%. A private-equity " +
          "fund (더함스파클사모투자 합자회사) holds " +
          "₩60bn of RCPS (issued 2025-08-12) that VOTE 1:1 with common, pay a 4% participating cumulative " +
          "dividend and redeem at 9% compound. They are booked as a liability, so no NCI shows. Goodai has a " +
          "call over them; press puts the co-funding at ~6:4. Goodai CONTROLS 99.95%, but its ECONOMIC share " +
          "is lower until the call is exercised — the same trap class as Craver.",
        // NO brandJa ON PURPOSE. Japan writes this brand スキンフード, which is
        // also the ordinary katakana for "skin food" AND the Japanese product
        // name of Weleda's Skin Food — a long-running non-Korean staple of that
        // shelf. Registering it credited Weleda's slots to Skinfood and
        // therefore to Goodai Global, verified against this repo's own matcher.
        // Its Japanese listings go unattributed unless they also carry the
        // Latin or Hangul form, which is the trade `attribution.ts` exists to
        // make.
        //
        // THE BARE LATIN NAME IS DENIED TOO (2026-10-07). This comment used to
        // say English writes Weleda's product as two tokens, so the Latin key
        // never had the exposure. The banked corpus says otherwise: Amazon DE
        // carries "WELEDA Skin Food Light Feuchtigkeitscreme … SkinFood Light"
        // (B07JK519V7, Facial skin care from 2026-10-03), closed up at the end
        // of the title, and the board credited it to Skinfood and so to Goodai
        // Global — the only Skinfood attribution in 74 banked days. The
        // brand keeps its own product lines as keys instead, each the brand
        // name followed by a line on theskinfood.com: none of them is a Weleda
        // product name, and none occurs in a banked title.
        neverMatch: ["Skinfood"],
        aliases: [
          "SKINFOOD Black Sugar",
          "SKINFOOD Royal Honey",
          "SKINFOOD Carrot",
          "SKINFOOD Peach Sake",
          "SKINFOOD Egg White",
          "SKINFOOD Rice",
        ],
      },
      // Two consolidated brands the map was missing (FY2025 audit note 42).
      // No brandJa for either — none was sourced, and katakana is never
      // transliterated by hand. Dr.nineteen stays `likely`: no trademark or
      // brand-store footer was read for it.
      {
        brand: "iUNIK", brandKo: "아이유닉", consolidated: true, from: "2024-09-30", confidence: "verified",
        note:
          "iUNIK Co. (㈜아이유닉) 100% of common (FY2025 audit; other holders own RPS Goodai must buy, " +
          "redemption " +
          "EBITDA-linked); ₩23.1bn cash; ₩3.5bn goodwill impaired in FY2025. The iunik.co.kr seller of " +
          "record, iUNIK Co. (BRN 581-87-01590), sits in Goodai's own HQ building.",
      },
      {
        brand: "Dr.nineteen", brandKo: "닥터나인틴", stakePct: 60, consolidated: true, from: "2025-09-30",
        confidence: "likely",
        note:
          "30% associate at end-2024 → 60% subsidiary (deemed acquired 2025-09-30); ₩0.8bn revenue after " +
          "combination in FY2025.",
      },
    ],
    readThrough: [
      {
        companyId: "kolmar-korea", relation: "odm", confidence: "verified", disclosed: true,
        brands: ["Beauty of Joseon"], skus: ["Relief Sun"],
        note: "The disclosure is Relief Sun specifically — NOT the whole Goodai portfolio, and not exclusive.",
      },
      {
        companyId: "cosmecca", relation: "odm", confidence: "uncertain", disclosed: false,
        note: "Company-level and press-asserted only: no brand is disclosed, so this renders as a chip with no per-brand rows.",
      },
    ],
  },
  {
    id: "craver",
    nameKo: "주식회사 크레이버코퍼레이션",
    nameEn: "Craver Corporation",
    listed: false,
    // The listing vehicle is the Japanese PARENT holdco, and the mandate is
    // press-only, so this stays `exploring` — and KRX's reported duplicate-
    // listing stance means this track and Goodai's may not both proceed.
    ipoStatus:
      "Japan listing via parent Craver Holdings deferred — Goodai now lists on KOSPI first (press, Oct " +
      "2026); SMBC Nikko mandate (press); Goodai owes the FIs a buyback if no qualified listing (FY2025 audit)",
    ipoState: "exploring",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "Chain: Goodai → TM Beauty (티엠뷰티, SPC) → Craver Holdings (크레이버홀딩스, Japan) → Craver → " +
      "SKIN1004. Control closed 2024-11-29 (both audits deem the acquisition 2024-11-30). The deal was 85% " +
      "of issued shares / 91.68% of voting shares for ₩245.6bn cash (NOT '2.456tn' — a 10x mistranslation " +
      "circulates), or ₩301.7bn including a ₩56.1bn put-obligation liability. The chain-level stake rose " +
      "from 85.37% to 94.82% of issued shares (97.29% of common, excluding RCPS) during 2025. Goodai holds " +
      "53.21% of TM Beauty and TM Beauty 88.71% of the Japanese holdco, so the LOOK-THROUGH economic " +
      "interest is ~44.8% on issued shares (45.9% on the common-share basis the audits use for profit " +
      "allocation). That is not 85%, and not the ~51.8% carried before the middle level was found. Craver " +
      "consolidates into Goodai: the TM Beauty sub-group was ₩678.0bn, 46% of Goodai's FY2025 revenue, " +
      "while more than half its profit is minority interest. A separate company (주식회사 스킨천사) was " +
      "absorb-merged into " +
      "Craver 2025-03-31 and no longer exists.",
    parent: {
      companyId: "goodai-global",
      // NO `stakePct`, deliberately. The field means a DIRECT holding in the
      // child, and Goodai holds none of Craver directly — the shares sit in
      // the TM Beauty chain (a ~0.01% direct stake in the Japanese holdco is
      // press-only and immaterial). Stamping 97.29% here also asserted that
      // level on the control date, when the closing was 85.37%. What the link
      // asserts is control from that date, which is true; the levels live in
      // the note, where they can be dated in prose.
      //
      // `from` is the deemed acquisition date both FY2025 audits give (funds
      // settled 2024-11-29), not the 2024-12-28 this row used to carry.
      //
      // `lookThroughPct` is 44.8 on ISSUED shares, counting Craver's 2.48%
      // participating, convertible RCPS as equity. On the common-share basis
      // the audits use to allocate profit it is 45.9. Both are consistent
      // bases — neither mixes them — and the economic field takes the issued
      // one. (A "46.2% voting chain" also circulated; TM Beauty has only
      // common shares, so it has no separate voting basis and 46.2 is void.)
      consolidated: true,
      lookThroughPct: 44.8,
      from: "2024-11-30",
      confidence: "verified",
      note:
        "FOUR levels, not three — and the third is in JAPAN. (1) Goodai holds 53.21% of TM Beauty at " +
        "end-2025: TM Beauty's FY2025 audit register shows 182,324 of 342,632 shares, all common, up from " +
        "24.21% at end-2024. Goodai's own audit books a 46.79% NCI, confirming 53.21%; the 53.51% printed in " +
        "Goodai's subsidiary table contradicts both and is not a separate basis. Financial investors hold " +
        "the rest (funds 미래에쿼티 제42호 22.19%, 에이준프라임 12.53%, 제이제이원 10.20%, 티피-뷰티 4·5호 " +
        "1.87%). (2) TM Beauty holds 88.71% of Craver Holdings K.K. (株式会社Craver Holdings; corporate " +
        "number (法人番号) 8010003047393; set up 2025-05-22 as a godo kaisha (合同会社), converted to a " +
        "kabushiki kaisha (株式会社) 2025-12-23). TM Beauty contributed ALL its Craver shares in kind " +
        "in 2025, so none remain held directly. Goodai holds ~0.01% of the holdco directly (press, " +
        "immaterial). (3) Craver Holdings holds 94.82% of Craver's issued shares (Craver's register); " +
        "excluding the 2.48% RCPS, which vote but are booked as liabilities, that is 97.29% of common. " +
        "Look-through: 0.5321 × 0.8871 × 0.9482 = 44.8% on issued shares, 45.9% on common shares. THE OLD " +
        "~51.8% WAS CORRECT ARITHMETIC ON A CHAIN MISSING A LEVEL (0.5321 × 0.9729). Craver still " +
        "CONSOLIDATES into Goodai, and more than half the sub-group's profit is minority interest: ₩28.5bn " +
        "of ₩38.9bn FY2025. Goodai's offer valuing Craver at ~₩1.2tn to buy the FIs out died on price in " +
        "Aug 2026. Goodai's FY2025 audit records an obligation to buy the other shareholders out if a " +
        "qualified listing is not completed. So the four levels stand, and Goodai (KOSPI) and Craver " +
        "Holdings (TSE) are on separate tracks.",
    },
    channelMateriality: "material",
    channelNote: "Amazon is a real channel for SKIN1004.",
    reviewBy: "2027-01-31",
    brands: [
      { brand: "SKIN1004", aliases: ["skin1004"], confidence: "verified" },
      { brand: "ZOMBIE BEAUTY", confidence: "likely" },
      { brand: "COMMONLABS", confidence: "likely" },
      // On cravercorp.com's live brand navigation (THIM and LA NOUVO are
      // commented out of the same menu) and in the Dec 2024 deal reports —
      // one primary signal, so `likely`, like its two siblings above.
      { brand: "IDENEL", brandKo: "이데넬", confidence: "likely" },
    ],
    readThrough: [
      {
        companyId: "cosmecca", relation: "odm", confidence: "uncertain", disclosed: false,
        note: "Company-level and press-asserted only — no brand disclosed, so no per-brand rows.",
      },
    ],
  },
  {
    id: "the-founders",
    nameKo: "주식회사 더파운더즈",
    nameEn: "The Founders Inc.",
    listed: false,
    // "Explicitly declined" overstated the source: the Aug 2025 piece reported
    // no plan as the journalist's finding, with no company quote declining.
    ipoStatus: "no known plan — 100% founder-owned, no outside equity; none on KRX KIND through 2026-09-29",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 연결감사보고서 (삼정회계법인, filed 2026-04-30).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260430000051",
    // THE SIGN WAS WRONG: "+68%" was REVENUE growth attached to operating
    // profit, which FELL. Read as a momentum signal, the old line said the
    // opposite of the audit.
    revenueNote:
      "OP FELL 11% WHILE REVENUE ROSE 68%: FY2025 consolidated revenue ₩717.7bn and OP ₩129.5bn vs FY2024 " +
      "(standalone) ₩427.8bn / ₩145.7bn, and margin fell 34% → 18% on expansion spending (press). " +
      "Like-for-like standalone: revenue ₩715.6bn (+67%), OP ₩131.8bn (−9.5%). FY2025 is the first " +
      "consolidated year (Anua, Inc. from 2025-01-01). 100% held by its co-CEOs (이선형, 이창주); no outside " +
      "equity (FY2025 audit). '~90% overseas' is a press figure on an FY2024 basis; the audit gives no " +
      "geographic split. 2025 also ended the no-debt run: an ₩80bn KDB short-term loan guaranteed by both founders (press). " +
      "TRAP: in Aug 2025 The Founders BOUGHT ~1% of HK-listed YesAsia (~₩4bn per press; the audit shows " +
      "₩4.06bn of listed equity bought in FY2025) — Anua's owner investing OUT, not Anua becoming listed. " +
      "The '₩1tn milestone' press is run-rate/GMV, not reported revenue.",
    reviewBy: "2027-06-30",
    channelMateriality: "material",
    channelNote:
      "Amazon is a primary channel for Anua.",
    brands: [
      { brand: "Anua", brandJa: "アヌア", brandKo: "아누아", confidence: "verified" },
      // fromlabs.kr's seller of record is 주식회사 더파운더즈 (the anua.kr BRN,
      // 814-86-00820), and the company's careers site lists it as one of its
      // three brands; the third, Project21, is pet goods and stays off the map.
      { brand: "FROM LABS", brandKo: "프롬랩스", confidence: "verified" },
    ],
    readThrough: [
      {
        companyId: "cosmax", relation: "odm", confidence: "likely", disclosed: true,
        brands: ["Anua"], disclosedIn: "Cosmax IR customer disclosure",
        note: "Non-exclusive: an ODM link captures manufacturing margin on the SKUs it makes, never the brand's revenue.",
      },
    ],
  },
  {
    id: "benow",
    nameKo: "주식회사 비나우",
    nameEn: "BENOW",
    listed: false,
    ipoStatus:
      "IPO preparing — Samsung Securities sole lead (since Sep 2024); preliminary review targeted within " +
      "2026 (earlier H1-2026 target lapsed), none on KRX KIND through 2026-09-29",
    ipoState: "pending",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 연결감사보고서 (다산회계법인, filed 2026-03-31), read
    // 2026-09-30: it confirms the press-sourced figures (₩324,958m /
    // ₩67,084m). The audit's own holder table (at 2025-12-31) REPLACES the
    // press end-2024 split.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260331002615",
    revenueNote:
      "FY2025 consolidated revenue ₩325.0bn (+22.0%), OP ₩67.1bn (−10.6%; margin 28.2% → 20.6%), per the " +
      "FY2025 audit. The two co-founders (이일주, 김대영) held 33.8% and 33.1% at 2025-12-31 (audit), with IMM and V1 funds " +
      "among the smaller holders. CJ OnStyle bought a ₩3bn secondary stake in Apr 2025 at ~₩0.9tn " +
      "valuation (press; NOT ₩30bn). No change of control found.",
    reviewBy: "2026-12-31",
    channelMateriality: "unassessed",
    brands: [
      { brand: "numbuzin", brandJa: "ナンバーズイン", brandKo: "넘버즈인", confidence: "verified" },
      // fwee.kr's seller-of-record footer names (주)비나우, BRN 833-87-01017 —
      // the same entity and BRN as numbuzin.com's.
      { brand: "fwee", brandKo: "퓌", confidence: "verified" },
    ],
    readThrough: [
      {
        companyId: "cosmax", relation: "odm", confidence: "verified", disclosed: true,
        brands: ["numbuzin"], disclosedIn: "Cosmax IR customer disclosure",
        note: "Disclosed for numbuzin; fwee is not covered by it. Non-exclusive.",
      },
    ],
  },
  {
    id: "beauty-selection",
    nameKo: "주식회사 뷰티셀렉션",
    nameEn: "Beauty Selection",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    // The FY2025 감사보고서 (삼일회계법인, filed 2026-04-01) — shareholder note, P&L and related parties.
    confidence: "verified",
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260401001126",
    revenueNote:
      "FY2025 revenue ₩248.1bn (FY2024 ₩135.7bn), OP ₩40.3bn (₩26.8bn) — standalone K-GAAP audit. Its " +
      "audit names 김미화 as controlling shareholder (지배주주) with 52.17% of all shares and the CEO (박재빈) " +
      "35.44%, other common 4.66% and preferred 7.73% at 2025-12-31; Altos Korea Opportunity Fund 5 holds a " +
      "right to nominate an outside director (Series A in 2022, ~₩13bn, Altos Ventures-led, press). No " +
      "change of control or IPO filing found.",
    reviewBy: "2027-06-30",
    channelMateriality: "material",
    channelNote:
      "A single-brand company whose Biodance masks sell abroad, with Amazon among their shelves.",
    brands: [
      {
        brand: "Biodance", brandJa: "バイオダンス", brandKo: "바이오던스", aliases: ["BIODANCE"], confidence: "verified",
        // The seller-of-record footer names 주식회사 뷰티셀렉션 (CEO 박재빈,
        // BRN 551-81-01715), and the company's own site introduces itself as
        // the team that made Biodance — two company-operated signals.
        source: "https://biodance.co.kr/",
      },
    ],
    readThrough: [
      {
        companyId: "genic", relation: "odm", confidence: "likely", disclosed: false,
        // Company-level only: an undisclosed (press-reported) link carries no
        // brand or SKU scope — see "an undisclosed link carries no brand scope".
        disclosedIn: "Genic H1 2026 half-year report, R&D table (product mention only)",
        note:
          "Genic's filings list the Bio-Collagen Real Deep Mask among products of its hydrogel R&D; no supply " +
          "contract is disclosed, and the supply relationship itself is press-reported. NOT sole — Cosmax's " +
          "Q2'26 IR deck also names Biodance as a customer.",
      },
    ],
  },
  {
    id: "torriden",
    nameKo: "주식회사 토리든",
    nameEn: "Torriden",
    listed: false,
    // The LG H&H talks did not "collapse in January": January is when the
    // review was first REPORTED; LG H&H filed its final decision not to buy
    // on 2026-05-19. Neither a sale process nor a minority stake is a listing
    // route, so the state stays `none` (the AXIS-Y/MBK rule).
    ipoStatus:
      "no IPO plan — LG H&H formally dropped its acquisition review 2026-05-19 (review first reported " +
      "2026-01-27); ~₩1tn control-sale talk Jun 2026; Goodai Global strategic MINORITY-stake MOU " +
      "2026-07-29 (existing shares, per press), % and price undisclosed, closing unconfirmed — company " +
      "says management control does not change",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 (예지회계법인, filed 2026-04-07).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260407003222",
    revenueNote:
      "FY2025 revenue ₩274.3bn (FY2024 ₩186.0bn), OP ₩60.4bn (₩52.0bn) — standalone K-GAAP audit " +
      "(auditor 예지회계법인). At 2025-12-31 four individuals held 100%: the co-CEOs (권인구, 이윤희) 45% and 25%, " +
      "plus two " +
      "other individuals at 25% and 5% — no financial or corporate holder. CAUTION: the FY2024 comparatives " +
      "carry the prior auditor's (현대회계법인) QUALIFIED opinion on opening inventory, so FY2024 cost of " +
      "sales and OP (₩52.0bn) sit on a qualified base; the revenue line is not the qualified item. PENDING, " +
      "not done: Goodai Global minority stake (MOU 2026-07-29) — write no stake until a closing and a " +
      "percentage are disclosed.",
    reviewBy: "2026-12-31",
    channelMateriality: "unassessed",
    brands: [
      {
        // "Dive-In" is the line name, and it is the English phrase "dive in":
        // kept as a name, denied as a key (the Beyond/Real Barrier rule).
        // Torriden's own listings name the brand beside the line, so the key
        // bought nothing the brand name does not.
        brand: "TORRIDEN", brandJa: "トリデン", brandKo: "토리든", aliases: ["Dive-In"], neverMatch: ["Dive-In"],
        confidence: "verified",
        source: "https://www.torriden.com/",
        note:
          "KIPRIS class 03: Torriden reg. 40-1640602 (filed 2020-02-24) and the Korean form (토리든) reg. " +
          "40-2261981 (filed 2023-02-01), both held by Torriden (주식회사 토리든) — no other holder; later " +
          "Torriden applications (2025-06, 2026-03) are also the company's own. Seller-of-record footer: " +
          "Torriden, BRN 760-86-00222 = DART register.",
      },
    ],
  },
  {
    id: "parket",
    nameKo: "주식회사 파켓",
    nameEn: "Parket",
    listed: false,
    // A conditional option in an interview is not a listing being weighed, so
    // the state stays `none` rather than `exploring`.
    ipoStatus:
      "no known plan — the CEO (황주업) keeps an IPO or M&A open 'once the company reaches a certain scale' " +
      "(Seoul Economic Daily interview 2026-09-23); no filing or mandate",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 (신한회계법인, filed 2026-03-26).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260326000056",
    // THE ONLY FACT THE OLD NOTE CARRIED WAS FALSE: Echo Marketing sold its
    // whole stake on 2025-06-26 (its own 사업보고서 and Parket's audit agree),
    // and Echo itself has since left KOSDAQ — so there is no listed
    // read-through here at all. And "subsidiaries" here are carried at COST
    // under the SME special treatment: neither consolidated nor equity-
    // accounted, so no subsidiary result reaches the figures.
    revenueNote:
      "ECHO MARKETING IS OUT, so there is no listed read-through: its 23.41% stake (ECHOMARKETING SG 15.14% " +
      "+ Daily&Co (데일리앤코) 8.27%, 73,785 shares), which Echo equity-accounted, was sold in full on " +
      "2025-06-26 per Echo's own FY2025 annual report (사업보고서), and Parket's audit names no holder with " +
      "significant influence at year-end. Echo itself left KOSDAQ on 2026-06-25; do not re-add a link from " +
      "the 2023 deal coverage. The CEO (황주업) held 87.36% at 2025-12-31 (62.51% a year earlier). FY2025 " +
      "revenue ₩83.7bn (FY2024 ₩47.9bn), OP ₩4.7bn (₩0.7bn) — standalone K-GAAP audit (auditor " +
      "신한회계법인). Subsidiaries (MIXSOON INC, IT, Spain, UK, HK 100%; Mexico 99%; TTVV (㈜티티브이브이) " +
      "53%; JDJD (㈜제이디제이디) 60%; CK Cheongdam (㈜씨케이청담) 45%; ZHOUSHAN PAKET fully impaired) are " +
      "neither consolidated NOR equity-accounted: under the SME special treatment and the 2022.12.2 " +
      "transitional rule Parket carries them at cost as available-for-sale securities, so no subsidiary " +
      "result reaches these figures.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "mixsoon", brandJa: "ミクスン", brandKo: "믹순", confidence: "verified",
        source: "https://mixsoon.co.kr/",
        note:
          "KIPRIS class 03: mixsoon in Korean (믹순) reg. 40-1725427 (filed 2020-03-04) and mixsoon reg. " +
          "40-1663642 (filed 2020-06-29), both held by Parket (주식회사 파켓); 2026 mixsoon applications are " +
          "also the company's. Seller-of-record footer: Parket, CEO (대표자: 황주업), BRN 260-87-00321 = DART " +
          "register.",
      },
    ],
  },
  {
    id: "ferenbell",
    nameKo: "주식회사 페렌벨",
    // THE REGISTERED SPELLING. "FERENBELL" was a romanisation of 페렌벨, not
    // the company's name: DART's card gives PERENNEBELL Co., Ltd., and so do
    // its subsidiaries and the KIPRIS holder record. The slug predates the fix
    // and stays, because ids are never changed.
    nameEn: "PERENNEBELL",
    listed: false,
    // The registered holder is JKL's VEHICLE, not JKL; the vehicle files
    // nothing on DART, so the JKL link rests on JKL's own portfolio page plus
    // press. "No preferred bidder" is an absence of reporting, not a filing.
    ipoStatus:
      "100% held by JKL Partners' Dec-2021 buyout vehicle (프리즘투유한회사); JKL sale process running since " +
      "mid-2025 — no preferred bidder reported through 2026-11-10",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 연결감사보고서 (대주회계법인, filed 2026-03-31).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260331002021",
    revenueNote:
      "FY2025 consolidated revenue ₩112.5bn (FY2024 ₩99.2bn — UNAUDITED comparative, first consolidated " +
      "year), OP ₩32.3bn (₩31.7bn); standalone ₩102.6bn / OP ₩30.6bn (FY2024 ₩96.3bn / ₩32.5bn). " +
      "Consolidates JNB COSMAP INDONESIA (99.94%); the HK and Shanghai subsidiaries were liquidated (2025, " +
      "2024). The CEO (진윤진) is the same in the audit and the somebymi.com footer; DART's company card still shows an old " +
      "CEO pair at an old Jung-gu (중구) address — the card is the stale one. ~₩600bn ask vs ~₩500bn-or-lower " +
      "street " +
      "view (IB Tomato, Jul 2026); ~₩110bn recovered by JKL through dividends (same report; the audit " +
      "shows ₩32bn paid in FY2025 and ₩22bn in FY2024).",
    reviewBy: "2027-03-31",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "SOME BY MI", aliases: ["SOMEBYMI"], brandJa: "サムバイミー", brandKo: "썸바이미", confidence: "verified",
        source: "https://www.somebymi.com/",
        note:
          "KIPRIS class 03: SOME BY MI in Korean (썸바이미) reg. 40-1255685 and SOMEBYMI reg. 40-1255686 " +
          "(both filed 2016-12-14) and SOME BY MI reg. 40-1720161 (filed 2020-02-25), all three filed by an " +
          "individual (이지은) and now held by PERENNEBELL (주식회사 페렌벨); every SOME BY MI (썸바이미) " +
          "cosmetics mark is held by PERENNEBELL. Seller-of-record footer: PERENNEBELL, CEO (대표자: 진윤진), " +
          "BRN 649-88-00410 = DART register.",
      },
    ],
  },
  {
    id: "isntree",
    nameKo: "주식회사 이즈앤트리",
    nameEn: "ISNTREE",
    listed: false,
    // A failed minority sale is not a listing route; recorded so a reader
    // does not rediscover the 2025 process and read it as live.
    ipoStatus:
      "no known plan — the CEO (김진우) holds 100%; a sub-50% stake sale to CJ Olive Young broke down over price " +
      "and other terms (Jul 2025, reported), no later process found",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 (한울회계법인, filed 2026-04-14).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260414001670",
    revenueNote:
      "FY2025 revenue ₩73.1bn (FY2024 ₩61.5bn), OP ₩12.1bn (₩14.9bn) — standalone K-GAAP audit; no " +
      "subsidiaries. The CEO (김진우) held 100% at both 2025-12-31 and 2024-12-31. Seller of record on " +
      "isntree.com is ISNTREE ((주)이즈앤트리), BRN 130-86-66821 = DART register.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "Isntree", aliases: ["ISNTREE"], brandJa: "イズエンツリー", brandKo: "이즈앤트리", confidence: "verified",
        source: "https://www.isntree.com/",
        note:
          "Korean is 이즈앤트리, not 이즌트리 — the registered name is 주식회사 이즈앤트리. KIPRIS class 03: " +
          "isntree reg. 40-1111539 (filed 2015-01-02) and IsnTree reg. 40-2431878 (filed 2024-09-26), both " +
          "held by the company.",
      },
    ],
  },
  {
    id: "leegeeham",
    nameKo: "주식회사 이지함화장품",
    // The registered English name (DART register, KIPRIS holder). "LJH" was a
    // marketplace shop slug, not the company's name; the slug stays.
    nameEn: "Leegeehaam Cosmetics",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 연결감사보고서 (세연회계법인, filed 2026-04-29).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260429000803",
    // THE DOUBLING IS CONSOLIDATION, NOT GROWTH: standalone revenue FELL. And
    // the owner of I'm From now consolidates into this company — carried as
    // the lab-and-company row's parent link (38.17%, from 2025-01-01).
    revenueNote:
      "FY2025 CONSOLIDATED revenue ₩69.0bn (FY2024 ₩33.6bn), OP ₩4.3bn (₩6.4bn) — the doubling is " +
      "CONSOLIDATION, not organic: Lab & Company (랩앤컴퍼니㈜; I'm From / SKIN&LAB / CHICA Y CHICO) " +
      "entered the scope in FY2025 at 38.17% after an additional share purchase (goodwill recognised) and " +
      "brought ₩40.4bn of revenue; Lab & Company's own FY2025 audit names Leegeehaam (㈜이지함화장품) as " +
      "its controlling parent (지배기업). Standalone revenue FELL: ₩25.7bn vs ₩31.2bn, OP ₩5.9bn vs " +
      "₩8.6bn. Also consolidates a 66.67% subsidiary (㈜센바이텍) and investment-fund vehicles. The CEO (김상명) " +
      "71.57%, another individual 7.92%, others 20.51%. The standalone audit was re-filed 2026-08-04 as an " +
      "amendment (기재정정) to fix transposed SG&A line labels; totals unchanged. drceuracle.com is a " +
      "parked for-sale domain — the brand's own mall is lghmall.co.kr.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "Dr.Ceuracle", aliases: ["drceuracle"], brandJa: "ドクターシュラクル", brandKo: "닥터슈라클", confidence: "verified",
        source: "https://www.lghmall.co.kr/",
        note:
          "KIPRIS class 03: Dr.Ceuracle reg. 40-1453419 and the Korean form (닥터 슈라클) reg. 40-1453420 " +
          "(both filed 2018-09-21), held by Leegeehaam Cosmetics (주식회사 이지함화장품) — no other holder; " +
          "2026 applications are also the company's. Seller-of-record footer: Leegeehaam Cosmetics, CEO " +
          "(대표이사: 김상명), BRN 106-81-90930 = DART register. Do NOT use drceuracle.com — it is a parked " +
          "domain for sale.",
      },
    ],
  },
  {
    id: "dfs-company",
    nameKo: "주식회사 디에프에스컴퍼니",
    nameEn: "DFS Company",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // No DART filings exist under the company name, so the store's seller-
    // of-record footer is the primary record.
    source: "https://haruharu.com/",
    revenueNote:
      "Private. No DART filings found under the company name and no KRX preliminary listing review ever " +
      "filed (KIND, 2015–2026-09), so there are no audited figures. Seller of record per the haruharu.com " +
      "footer: DFS Company (주식회사 디에프에스컴퍼니), BRN 770-88-00219, CEO (대표) Jaewon Jeong, " +
      "Seongsuil-ro 89 (성수일로 89), Seongdong-gu, Seoul; the global store's terms name 'DFS Company Co., " +
      "Ltd.' at the same address. No " +
      "investment, M&A or listing plan found.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "Haruharu Wonder", brandJa: "ハルハルワンダー", brandKo: "하루하루원더", aliases: ["Haruharu", "haruharu wonder"], confidence: "verified",
        // WHO OWNS THE BRAND is narrower than who sells it: the operating
        // company is confirmed, but the Korean marks sit with individuals —
        // which matters for any sale or investment, not for tradability.
        note:
          "KIPRIS class 03: Haruharuwonder (reg. 40-1573958) and haruharu (reg. 40-1352894) are held by an " +
          "INDIVIDUAL, JEONG Jae Won (정재원), the same romanised name the store footer gives for its CEO " +
          "(대표), " +
          "not by the company. Both were first filed by another individual, who still personally holds the " +
          "class-35 marks haruharu (40-1672138) and Everyday Solution Haruharu (40-1536759). DFS Company's " +
          "own twelve 2017 filings (PINKY SWEAR, gorogoro (고로고로), 120vt and others) were all refused or " +
          "abandoned. " +
          "The company sells the brand; the Korean marks sit with individuals.",
      },
    ],
  },
  {
    id: "four-company",
    nameKo: "주식회사 포컴퍼니",
    // One word, as registered: DART gives "Fourcompany Co.,Ltd." and every
    // subsidiary (Fourcompany Japan, Fourcompany, Inc.) is spelled the same way.
    nameEn: "Fourcompany",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 on DART (한울회계법인, filed 2026-04-10).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260410000734",
    revenueNote:
      "FY2025 revenue ₩165.8bn (FY2024 ₩84.6bn), OP ₩14.4bn — standalone K-GAAP audit, subsidiaries " +
      "(e.g. Fourcompany Japan 95%) carried at cost. Private; the largest shareholder is an individual and " +
      "the related-party note names no parent. The 나로부터 'rename' is REFUTED: 나로부터주식회사 " +
      "(Narobooter) is a separate corporation — own 법인등록번호 110111-6969509 vs 110111-6360765 here, own " +
      "BRN 568-81-01241, founded 2018-12-28, DART industry 의약품 도매업, no Korean trademarks as applicant " +
      "or holder. A rename keeps the registration number; these differ, so there was never a direction to " +
      "find. The link rests on three primary records: the abib.com seller-of-record footer ((주)포컴퍼니, " +
      "대표자 김민우, BRN 232-88-00610), DART (same BRN, established 2017-03-30, 화장품 제조업), and KIPRIS " +
      "(아비브 in class 03 held by the company). DART's company card still shows CEO 이영민 at a 송파구 " +
      "address; the audited statements and the footer agree on 김민우 at 언주로 538, so the card is the " +
      "stale one.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "Abib",
        brandJa: "アビブ",
        brandKo: "아비브",
        confidence: "verified",
        source: "https://abib.com/",
        note:
          "KIPRIS class 03: 아비브 reg. 40-1414535 (filed 2018-03-15 by 주식회사 포컴퍼니) and ABIB reg. " +
          "40-1214310 (filed 2016-03-11 by an individual, now held by 주식회사 포컴퍼니). No other holder of " +
          "either mark in cosmetics.",
      },
    ],
  },
  {
    id: "hi-nature",
    nameKo: "하이네이처(주)",
    nameEn: "Hi Nature",
    listed: false,
    // Worded to avoid "filed"/"preparing"/"announced": bridge.expressionOf
    // keyword-sniffs those to raise the IPO-PENDING chip, so "no announced IPO"
    // rendered Purito as a pending listing — a negation the sniff cannot see.
    ipoStatus: "PE-owned — no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "likely",
    channelMateriality: "material",
    channelNote: "Amazon is a real channel for Purito.",
    // The FY2025 감사보고서 (한영회계법인, filed 2026-03-31) — holder table and P&L; the fund above the
    // vehicle is press-sourced (dealsite 139656). Row confidence stays `likely`: the ownership half is
    // filing-read, the Purito brand link is not.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260331002206",
    revenueNote:
      "FY2025 revenue ₩68.4bn (FY2024 ₩34.0bn), OP ₩20.4bn (₩10.0bn) — standalone K-GAAP audit. CEO 조인제. " +
      "Its FY2025 audit names one shareholder, 코스톤네이처홀딩스 유한회사 (Coston Nature Holdings), with 100% " +
      "and as its parent. That the vehicle belongs to PE firm Coston Asia, which bought the company in 2022 " +
      "for ₩37.3bn out of its second blind fund, is press-reported (dealsite), not in the audit. The OPCO is " +
      "what carries the brand and holds the Amazon slots; the vehicle and the fund are ownership metadata " +
      "above it, not the entity to attribute to. The Purito brand link itself rests on no primary record " +
      "read: purito.com names no company.",
    reviewBy: "2027-06-30",
    brands: [{ brand: "Purito", brandJa: "ピュリト", brandKo: "퓨리토", aliases: ["Purito Seoul"], confidence: "likely" }],
  },
  {
    id: "asiamastertrade",
    // The registered form, with 주식회사 AFTER the name (DART, the audit report
    // and KIPRIS all agree) — 포컴퍼니 above carries it before.
    nameKo: "아시아마스터트레이드 주식회사",
    nameEn: "Asia Master Trade",
    listed: false,
    // A minority investment with the founder keeping control is not a listing
    // route, so the state stays `none` — the same rule as a sale process.
    ipoStatus: "founder-controlled; MBK 40% minority stake agreed 2026-09-07, completion unconfirmed — no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 on DART (동현회계법인, filed 2026-04-10).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260410002228",
    revenueNote:
      "FY2025 revenue ₩74.0bn (FY2024 ₩40.9bn), OP ₩27.8bn — standalone K-GAAP audit. At 2025-12-31 the " +
      "founder and representative director 위에민 (Maggie Yue; DART: YUE MIN) held 100%. STAKE CHANGE " +
      "PENDING, not done: the company's own 2026-09-07 release says MBK Partners will buy 40% for ~₩172bn " +
      "(~₩430bn valuation), the founder keeping 60% and control 'following completion'. The signing date " +
      "is press-only and conflicting (Hankyung 09-03: SPA signed in August; The Guru 09-08: signed 09-07), " +
      "so the row dates the deal by the release. No closing was found as of 2026-11-10, so do not write " +
      "60/40 as fact until one is. The brand link rests on three primary records: the axis-y.co.kr " +
      "seller-of-record footer (아시아마스터트레이드(주), BRN 107-88-01119), DART (same BRN, homepage " +
      "www.axis-y.com) and KIPRIS (the class-03 AXIS-Y mark is the company's).",
    reviewBy: "2026-12-31",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "AXIS-Y",
        brandJa: "エクシスワイ",
        confidence: "verified",
        source: "https://axis-y.co.kr/",
        note:
          "KIPRIS class 03: 'AXIS-Y CLIMATE INSPIRED SKINCARE SOLUTIONS' reg. 40-1466376 (filed 2018-06-14 " +
          "by 아시아마스터트레이드 주식회사, still its holder) — the only AXIS-Y mark in cosmetics.",
      },
    ],
  },
  {
    id: "lab-and-company",
    nameKo: "랩앤컴퍼니(주)",
    nameEn: "Lab & Company",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "unassessed",
    source: "https://imfrom.co.kr/shopinfo/company.html",
    // THE ROW HAD NO PARENT while the re-verified leegeeham row said Leegeehaam
    // consolidates it. Both companies' FY2025 audits (two different auditors)
    // agree on 38.17% and on Leegeehaam as the controlling parent from
    // end-2025; neither says how control is held at 38%, so the note says so
    // rather than supplying a reason.
    revenueNote:
      "CONSOLIDATED BY LEEGEEHAAM COSMETICS (이지함화장품) FROM FY2025 at 38.17%, a stake under half, and " +
      "neither company's audit says how control is held at that level. Lab & Company's own FY2025 audit " +
      "names Leegeehaam its controlling parent; a year earlier the parent was the VEP fund (브이이피 " +
      "미학지능3호펀드) with 76.0%, half-owned by Leegeehaam. Still unlisted either way: Leegeehaam has no " +
      "listing plan, so I'm From stays private. Established 2009. The I'm From mall's own seller-of-record " +
      "footer gives Lab & Company (랩앤컴퍼니(주)) with BRN 105-87-32598 at the company's Gangnam address " +
      "— a disclosure mandated by the E-Commerce Act (전자상거래법), which settles the brand link. I'm " +
      "From (아임프롬) is a trading name on the same BRN, NOT a separate entity. FY2025 revenue ₩40.4bn " +
      "(its audit and Leegeehaam's consolidation agree).",
    parent: {
      companyId: "leegeeham",
      stakePct: 38.17,
      consolidated: true,
      // The whole of FY2025 is in Leegeehaam's consolidated revenue
      // (standalone ₩25.7bn + this ₩40.4bn + a ₩2.9bn subsidiary ≈ ₩69.0bn),
      // so the link starts with the fiscal year. Before it, FY2024
      // consolidated revenue (₩33.6bn) did not include this company.
      from: "2025-01-01",
      confidence: "verified",
      // Leegeehaam's FY2025 연결감사보고서 (세연회계법인): the subsidiary
      // table, goodwill note and subsidiary summary. Corroborated by Lab &
      // Company's own FY2025 감사보고서 (회계법인세진, DART 20260406000982):
      // shareholder table and related-party note.
      source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260429000803",
      // TRAP: Leegeehaam's consolidated audit prints the share count as
      // 68,172 beside 38.17%. The company's own register reads 38,172 of
      // 100,000; 68,172 would imply 68%.
      note:
        "38,172 of 100,000 shares (Lab & Company's own FY2025 audit: Leegeehaam 38.2%, the VEP fund 37.8%, " +
        "others 24.0%). Leegeehaam's consolidated audit misprints the count as 68,172 beside the correct " +
        "38.17%; 68,172 would imply 68%. Consolidated: all of Lab & Company's revenue (₩40.4bn in FY2025) " +
        "is in Leegeehaam's top line. How: at end-2024 Lab & Company's parent was the VEP fund (브이이피 " +
        "미학지능3호펀드, 76.0%), which Leegeehaam half-owned and consolidated — about 38% look-through, but " +
        "Lab & Company's revenue was not in Leegeehaam's FY2024 figures. During 2025 Leegeehaam withdrew " +
        "from the fund (탈퇴) and now holds 38.17% directly; the fund keeps 37.8% and is recorded as having " +
        "significant influence. The audit calls it an 'additional acquisition' (추가인수) that created " +
        "goodwill. That the shares came to Leegeehaam in kind on the withdrawal is an inference from matching " +
        "amounts (₩10.76bn of fund interest out, ₩10.19bn of Lab & Company in), not a filed statement. " +
        "Neither audit states the basis of control at 38.17%.",
    },
    reviewBy: "2027-06-30",
    brands: [
      { brand: "I'm From", aliases: ["Im From"], brandJa: "アイムフロム", brandKo: "아임프롬", confidence: "verified" },
      { brand: "SKIN&LAB", brandKo: "스킨앤랩", confidence: "likely" },
      { brand: "CHICA Y CHICO", brandKo: "치카이치코", confidence: "likely" },
    ],
  },
  {
    id: "gp-club",
    nameKo: "주식회사 지피클럽",
    nameEn: "GP Club",
    listed: false,
    // The 2021 attempt is recorded so nobody revives it: it named managers for
    // a pre-IPO round and targeted H2 2021, and no listing review followed.
    ipoStatus:
      "no current plan — its own 2021-03-09 release named NH, Samsung and Korea Investment as managers " +
      "(주관사) for a " +
      "pre-IPO round and targeted a listing in H2 2021; it has never filed a KRX preliminary listing review " +
      "(KIND, 2015–2026-09)",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 연결감사보고서 (한영회계법인, filed 2026-03-31).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260331002673",
    // THE DIRECTION OF CONTROL IS THE POINT: KODI is GP Club's consolidated
    // SUBSIDIARY, so owning KODI buys none of JM Solution. And cosmetics is
    // under a quarter of this group's top line. Two primary figures exist for
    // the 2024 purchase (28.34% in KODI's filing, 26.95% in the audit), so
    // both are quoted rather than one silently picked.
    revenueNote:
      "FY2025 consolidated revenue ₩431.0bn (FY2024 ₩375.8bn), operating loss ₩9.8bn (FY2024 loss " +
      "₩21.2bn). By the audit's own revenue categories, only ₩101.4bn (+15% YoY) is cosmetics and " +
      "₩329.3bn is general merchandise (잡화); the appliance subsidiary Valiant (발리안트) alone sold " +
      "₩188.1bn. The CEO " +
      "(김정웅) holds 47.9%. GP Club holds 36.78% of KOSDAQ-listed KODI (080530.KQ, a colour-cosmetics " +
      "OEM/ODM; 4,071,984 shares at 2026-06-30) and CONSOLIDATES it; the CEO holds a further 4.75% " +
      "personally (largest-shareholder group 41.69%). Control dates from 2024-03-29 (KODI's filing records " +
      "28.34% that day; GP Club's audit describes the purchase as 26.95%). KODI is GP Club's SUBSIDIARY, " +
      "so a KODI holder gets none of JM Solution. KODI sold ₩0.46bn to the GP Club group in H1 2026 " +
      "against ₩43.6bn of revenue (~1%): an ownership link, not a manufacturing dependence.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "JM Solution", aliases: ["JMsolution"], brandJa: "ジェイエムソリューション", brandKo: "제이엠솔루션", confidence: "verified",
        note:
          "KIPRIS class 03: JMsolution in Korean (제이엠솔루션) reg. 40-1218113, JMsolution " +
          "40-1218114/-1218115 and JMSOLUTION 40-1286281 are held by GP Club ((주)지피클럽). They were first " +
          "filed in 2016–17 by its 94.3% subsidiary JOR R&D (제이오알알앤디) and assigned to the parent. " +
          "gpclub.co.kr lists JMsolution, JMsolution " +
          "LIFE, JMsolution BABY&MAMA and Dr.JMsolution among its brands.",
      },
      {
        // A second in-house brand the map was missing: on gpclub.co.kr's
        // brand menu, and KIPRIS gives the class-03 marks to the company. No
        // brandJa — none was sourced.
        brand: "jmella", brandKo: "제이멜라", confidence: "verified",
        note:
          "KIPRIS class 03: JMELLA reg. 40-1448930 and the Korean form (제이멜라) reg. 40-1872942, held by GP " +
          "Club ((주)지피클럽).",
      },
    ],
  },

  // ═══ ODM / OEM — where private-brand momentum becomes tradable ════════════
  {
    id: "cosmax",
    // The registered form puts the suffix AFTER the name (H1 2026 반기보고서:
    // "당사의 명칭은 '코스맥스 주식회사'"; its own DART patent notices agree).
    nameKo: "코스맥스 주식회사",
    nameEn: "Cosmax",
    ticker: "192820.KS",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    // The IR page linking the Q2'26 deck the customer names below come from.
    source: "https://www.cosmax.com/en/investor-relations/cosmax-q2-2026-earnings/",
    // TWO CLAIMS DROPPED. "The ONLY listed ODM that publishes its customer
    // list" could not be established and has counterexamples (Kolmar's own
    // release names Goodai's brands; TONYMOLY's filing names its ODM SKUs).
    // And a customer leaving the deck is NOT a lost customer — the deck simply
    // stops naming it. Reading silence as churn is the error this note guards.
    // KEMINOVA is the >50%-but-not-consolidated trap: 51% held, equity-
    // accounted because the filing judges there is no control, so it adds no
    // revenue line however the percentage reads.
    revenueNote:
      "Global #1 cosmetics ODM by its own filing's measure (ODM-segment revenue). FY2025 consolidated " +
      "revenue ₩2.40tn, OP ₩195.8bn (8.2% OPM). Kolmar Korea's larger ₩2.72tn consolidated line is not a " +
      "counterexample: it carries HK inno.N's pharma, and Kolmar's cosmetics segment was ₩941bn in H1'26 " +
      "against Cosmax's ₩1.48tn. Bought 51% of Italian maker KEMINOVA ITALIANA on 2026-04-30 (₩17.1bn) but " +
      "EQUITY-ACCOUNTS it: no control despite >50%, with a shareholders' agreement over the remaining " +
      "stake, so it adds no revenue line. The quarterly IR deck names Korea customers in plain text, and " +
      "the list ROTATES: Q4'25 medicube, Jung Saem Mool (정샘물), Anua, So'Natural (쏘내추럴), Benow " +
      "(비나우, numbuzin); Q1'26 drops Benow; Q2'26 reads medicube, Anua, Jung Saem Mool, Biodance. A name " +
      "leaving the deck only stops being named; the deck is silent on whether that business continued. " +
      "ODM links are non-exclusive and capture manufacturing margin only.",
    reviewBy: "2026-12-31",
    channelMateriality: "not_applicable",
    channelNote:
      "An ODM earns manufacturing margin on its customers' products. A customer's Amazon slots are places in Amazon's ranking, not sales, and never revenue for this ticker.",
    brands: [],
  },
  {
    id: "kolmar-korea",
    nameKo: "한국콜마 주식회사",
    nameEn: "Kolmar Korea",
    ticker: "161890.KS",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    // H1 2026 반기보고서 — the primary record for every stake in the note.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721",
    // The 100m units are a PORTFOLIO figure. This row used to pin them to one
    // SKU, which is the same fan-in error the scoped read-throughs exist to
    // stop in the other direction.
    // Yonwoo was halted 2024-02-08 and DELISTED 2024-03-06 (KRX notice) — not
    // "Feb 2024" — and HK inno.N is CONSOLIDATED, which is why the top line is
    // bigger than the cosmetics business.
    revenueNote:
      "The OPCO. Company-announced (2026-03-24): sun-care products co-developed with Goodai passed 100m " +
      "units cumulatively over five years. That is a PORTFOLIO figure, not one SKU; the release names " +
      "Beauty of Joseon Relief Sun (explicitly co-developed, 2021), Round Lab's Birch sun cream and " +
      "SKIN1004's sun line. Owns Yonwoo 100% (packaging; 100% by share exchange 2024-02-14; ex-KOSDAQ " +
      "115960, trading halted from 2024-02-08 and DELISTED 2024-03-06, so no live ticker), 43.01% of HK " +
      "inno.N (consolidated, so its pharma sits in the ₩2.72tn FY2025 top line), and 99.46% of mask maker " +
      "Kolmask (콜마스크; 97.9% bought from sister company Kolmar BNH, closed 2026-02-02, then topped up " +
      "from individual holders). Kolmar Holdings (024720) reaches these only through its 26.31% of " +
      "161890.",
    reviewBy: "2027-06-30",
    channelMateriality: "not_applicable",
    channelNote:
      "Same as every ODM: a customer's Amazon slots are places in Amazon's ranking, not sales, and never this company's revenue.",
    brands: [],
  },
  {
    id: "cosmecca",
    nameKo: "주식회사 코스메카코리아",
    nameEn: "Cosmecca Korea",
    ticker: "241710.KQ",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    // H1 2026 반기보고서 — FY2025 figures, the Englewood stake and holders.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003595",
    // "Best of the listed ODMs" was refuted by two listed ODMs on this very
    // map (Genic, and Cosmecca's own Englewood Lab). The comparison margins are
    // FY2025 consolidated, from each company's DART filing.
    // "No customer reaches 10%" is what the business section says; the NOTES
    // to the same filings disclose one that does. Quote the notes.
    revenueNote:
      "FY2025 revenue ₩640.9bn (+22.2%), OP ₩83.5bn (13.0% OPM). That beats Cosmax (8.2%) and Kolmar " +
      "Korea's consolidated 8.8% (which mixes in pharma), but it is NOT the best listed ODM: Genic ran " +
      "19.1%, and Cosmecca's own US arm Englewood Lab 17.2%. Korea (separate) entity Q4'25 revenue +53.8% " +
      "YoY. Owns Englewood Lab 66.67%, stepped up from 50.0% in H1'26. Committed ~₩200bn to capacity in " +
      "2026: the ₩64bn Ochang plant bought from Hansol Technics (closing 2026-12-24) plus ₩136bn of new " +
      "facilities through 2030. Customer links (Beauty of Joseon, SKIN1004) are PRESS-ASSERTED only; its " +
      "filings name no customer and anonymise clients as 'Customer B etc.' (VT's own H1 2026 filing does " +
      "name Cosmecca as a main supplier — a customer-side disclosure.) The business section says no " +
      "customer reaches 10% of revenue, but the notes to the same filings disclose one unnamed customer " +
      "that does: ₩71.2bn in FY2025 (~11% of consolidated revenue) and ₩51.2bn in H1'26 (~12.5%, against " +
      "₩2.3bn in H1'25). The filings do not say whether it is the same customer.",
    reviewBy: "2026-12-31",
    channelMateriality: "not_applicable",
    channelNote:
      "ODM — a customer's Amazon slots are places in Amazon's ranking, not sales, and never this company's revenue.",
    brands: [],
  },
  {
    id: "genic",
    nameKo: "주식회사 제닉",
    nameEn: "Genic",
    ticker: "123330.KQ",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    // H1 2026 반기보고서 — holder, customer concentration, capacity and the
    // Biodance product mention.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001174",
    // TWO CORRECTIONS. "DISCLOSED contract" overstated the record: KIND holds
    // no 단일판매·공급계약 for 2023–2026 and the contract list names no
    // Biodance counterparty — the primary tie is an R&D-table product mention.
    // And the row hid a listed parent: Soulbrain Holdings consolidates Genic
    // from 2024-07-15, a consolidation date that makes any Soulbrain YoY across
    // Q3 2024 inorganic. Soulbrain is not on this map, so it is prose, not a
    // ParentLink.
    revenueNote:
      "34.55% held by Soulbrain Holdings (036830.KQ, not on this map), which CONSOLIDATES it on de facto " +
      "control from 2024-07-15. That day a third-party allotment to Soulbrain took it to 34.55%; before " +
      "it, Genic was Soulbrain's equity-method associate, so any Soulbrain YoY spanning Q3 2024 is " +
      "inorganic. FY2025 revenue ₩78.2bn (+56.7%), OP ₩15.0bn (19.1% OPM); H1'26 revenue ₩78.6bn already " +
      "matched all of FY2025. OEM/ODM was 88% of H1'26 sales. One anonymised customer ('Customer A', A사) " +
      "was 58% of " +
      "FY2025 and 70% of H1'26 revenue; the filing does not name it. Biodance: the filings carry NO supply " +
      "contract (the contract list holds only retail and home-shopping framework deals), but they list " +
      "Biodance's Bio-Collagen Real Deep Mask among products of Genic's hydrogel R&D. The supply " +
      "relationship itself is press-reported. Hydrogel-mask capacity (single-shift basis) went 59.9m " +
      "(FY24) → 97.3m (FY25) units; H1'26 output was 80.5m against a half-year capacity of 63.1m " +
      "(127.6%). Do NOT present it as Biodance's sole supplier. Cosmax's Q2'26 IR deck also names Biodance " +
      "as a customer (no product named), and press reports also name Encos (엔코스) and iCure (아이큐어) as " +
      "Biodance mask makers (not in any filing read).",
    reviewBy: "2027-06-30",
    channelMateriality: "not_applicable",
    channelNote:
      // The map marks the Biodance link "reported, not disclosed" (Beauty Selection's readThrough, disclosed: false):
      // the note carries that qualifier rather than stating the link as a fact.
      "ODM — Genic is reported, not disclosed, to make Biodance masks; a Biodance slot is a place in Amazon's ranking held by its owner, Beauty Selection: not sales, and not Genic's revenue.",
    brands: [],
  },
  {
    id: "cnc-intl",
    nameKo: "주식회사 씨앤씨인터내셔널",
    nameEn: "C&C International",
    ticker: "352480.KQ",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    // H1 2026 반기보고서 — holder table, the 75.04% group, the PEF's GP, the
    // financials and the customer statements.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002473",
    // The sponsor label "Ascent EP" is stale (the GP renamed itself), so the
    // screen key is the SPV, Beauty Synergy. And the founders are not an
    // independent 33.8% float: a shareholders' agreement makes them joint
    // holders, so the control group is 75.04% — which matters for free float
    // and for any tender.
    revenueNote:
      "Colour-cosmetics ODM. FY2025 revenue ₩288.5bn (+2.0%), OP ₩22.2bn (7.7% OPM, down 23.5%); H1'26 OP " +
      "₩4.6bn on ₩144.2bn (3.2%), with a net loss. Building a ₩79bn Cheongju plant (Feb 2026 – Sep 2027). " +
      "Beauty Synergy has been the 41.22% largest shareholder since 2025-10-17. It is the SPV of a PEF " +
      "whose GP filed as Ascent Equity Partners in Oct 2025 and appears as PACM Private Equity " +
      "(피에이씨엠프라이빗에쿼티) in the H1'26 holder section after a reported Dec 2025 rename (the same " +
      "filing's director bios still print the old name), so screen on Beauty Synergy, not 'Ascent'. The " +
      "founder family (배은철 / 최혜원 / 배수아; 배수아 is co-CEO) keeps 33.8%, but a 2025-08-29 " +
      "shareholders' agreement binds it to Beauty Synergy and it files as joint holder: the control group " +
      "is 75.04%. Customer links to rom&nd, 3CE and AMUSE are press-only; CLIO's is disclosed from the " +
      "customer's side (CLIO's H1 2026 half-year report (반기보고서) names C&C as its second-largest " +
      "supplier, ₩11.2bn). Its " +
      "own filings name one customer, " +
      "Amorepacific (a 2019 quality-testing agreement, and first place in its ODM-partner evaluation in " +
      "2020, 2024 and 2025), and put the top three customers (Korea and North America) at ~24.5% of " +
      "sales.",
    reviewBy: "2027-06-30",
    channelMateriality: "not_applicable",
    channelNote:
      "ODM — a customer's Amazon slots are places in Amazon's ranking, not sales, and never this company's revenue.",
    brands: [],
  },

  // ═══ DISTRIBUTION ════════════════════════════════════════════════════════
  {
    id: "silicon2",
    nameKo: "주식회사 실리콘투",
    nameEn: "Silicon2",
    ticker: "257720.KQ",
    listed: true,
    tier: "distributor",
    confidence: "verified",
    // H1 2026 반기보고서 (DART; KRX KIND copy acptno 20260814003341, the one
    // actually read while DART refused connections on 2026-09-29). Its
    // consolidated note 4 carries the regional and customer figures below.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003895",
    // THREE CORRECTIONS, each from the filings: "iHerb >half" of the US book
    // was about a third; Goodai is a brand SUPPLIER the press called a
    // "customer"; and the Hansung USA deal has no primary closing record (its
    // terms are now read from Goodai's own audit note). "CVC" is an INFERENCE
    // from the two directors the 2026-10-01 EGM elected, both CVC executives
    // (임시주주총회결과, DART 20261001900444) — no filing names Starlink's
    // owner, and the board, not Starlink, is filed as their 추천인 (EGM notice,
    // DART 20260916000173) — so the note says what it rests on.
    revenueNote:
      "Operates StyleKorean; wholesale (CA) was 94.3% of H1 2026 revenue of ₩749.2bn. Not primarily a US " +
      "story: by the H1 2026 filing's regional note, EU 33.3% + UK 9.2% against US 18.0% + Canada 2.2%. NOT " +
      "customer-concentrated: no customer reached 10% of revenue in H1 2026 or FY2025. The largest named " +
      "customer was Boots UK at 4.08% in H1 2026. In FY2025 it was iHerb at 6.13% (₩68.4bn), about a third " +
      "of that year's ₩201.8bn US revenue, not over half. Company IR says it EXITED Amazon's low-margin " +
      "fulfilment business (Amazon ~zero). The filings never name Amazon, but fulfilment revenue fell from " +
      "8.18% (FY2024) to 2.76% (FY2025) and 1.60% (H1 2026). Press reported Goodai's brands at 23.6% of " +
      "Q3'25 revenue but only 2.7% of US revenue (Hankyung, 2026-03-02). Goodai owns brands Silicon2 buys " +
      "and resells, which makes it a SUPPLIER the press calls its largest 'customer'; the filings' " +
      "customer tables name only retailers. Live risk: Goodai agreed (board resolution 2026-01-27; Goodai " +
      "FY2025 audit note 45) to take 60% and 4 of 5 board seats of US distributor Hansung USA; no primary " +
      "closing record was found. CVC-LINKED CAPITAL ENTERS: ₩300bn of voting RCPS went to Starlink " +
      "Investment L.P. (Jersey; 100% Starlink Group L.P.), paid 2026-09-15: 6,666,666 shares at ₩45,000, " +
      "or 9.23%, with a one-year lock-up. They convert 1:1 from 2027-09-15, and the HOLDER may demand cash " +
      "redemption from 2029-09-15 at issue price + 2% p.a., so treat part of the ₩300bn as debt-like. A " +
      "2026-08-18 shareholders' agreement binds the founder's (김성운) entire 26.15% with Starlink: board " +
      "composition, prior-consent rights over major management matters, transfer restrictions and a " +
      "right of first offer. Starlink is filed as a joint holder; the founder's group holds 48.59% with it " +
      "(shares basis) and about 39.4% without, and 5.11% of the company's shares, held by the founder, are " +
      "lodged with the court as tax security. The filings do not name Starlink's owner: the CVC link rests " +
      "on the 2026-10-01 EGM electing two CVC Capital Partners executives as non-executive directors " +
      "(기타비상무이사) for three-year terms, with 98.1% of votes cast: 이원배 (Principal, Singapore) and " +
      "조은철 (Senior Managing Director, CVC Capital Partners Korea). The board, not Starlink, is filed as " +
      "nominating both. The 3Q26 quarterly report (분기보고서, filed 2026-11-13) lists six directors at " +
      "2026-09-30 — three executive, three independent — and notes the two elected on 2026-10-01 on top.",
    // The 2026-10-01 EGM result is filed (DART 20261001900444): both CVC
    // executives were elected. The 3Q26 report (DART 20261113000882) is the
    // first filing to list the board after the EGM; it gives the 2026-09-30
    // board and footnotes the two elected the next day, so the note states
    // both rather than adding them into a total no filing prints.
    reviewBy: "2027-06-30",
    channelMateriality: "not_applicable",
    channelNote:
      "Company IR says it exited Amazon's low-margin fulfilment business and its Amazon contribution is about zero; the filings never name Amazon, but fulfilment fell to 1.60% of H1 2026 revenue. Its top-10 book is a different lens, never an Amazon read-through.",
    brands: [],
  },

  // ═══ SILICON2 TOP-10 BRANDS — private owners, verified 2026-07-25, ═══════
  // ═══ re-verified from both sides' filings 2026-09-30 ═════════════════════
  // Silicon2 publishes a "brand equity investment" table (1Q2026 IR Book p.13)
  // listing minority stakes in several of the brands it distributes. Those are
  // EQUITY-METHOD ASSOCIATES, not subsidiaries: only a share of net income
  // reaches Silicon2, below the operating line. The distribution relationship
  // (which flows through Silicon2's revenue) is usually the larger linkage —
  // and where BOTH companies disclose the same purchase figure it is now
  // encoded as its own `distributor` read-through, instead of living only in
  // this comment.
  {
    id: "pyunkang",
    nameKo: "주식회사 편강한방피부과학연구소",
    // The registered English name (DART company card; KIPRIS holder record).
    // The old string appeared in no primary record.
    nameEn: "PyunKang Korean medicine Skin Laboratory Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 (신우회계법인, filed 2026-04-03) — roster and P&L.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260403002746",
    // THE OLD TRAP SENTENCE WAS TRUE BUT MISLEADING. The clinic is not the
    // brand owner — but the brand owner's LARGEST shareholder holds the
    // clinic's own name mark, filed by the clinic's owner. The note stops at
    // what that shows: who controls (주)편강 is not established.
    revenueNote:
      "FY2025 revenue ₩36.56bn (FY2024 ₩36.60bn, itself +60% on FY2023's ₩22.93bn); net income ₩2.68bn. " +
      "Q1 2026 net income fell to ₩61.7m on ₩7.87bn revenue. H1 2026 revenue was ₩17.19bn (flat YoY) and " +
      "net income ₩322m (H1 2025 ₩928m), so Q2 recovered a little from Q1 but H1 margin is about a third " +
      "of last year's. Silicon2's purchases fell ~30% to ₩9.57bn in FY2025 (~26% of Pyunkang's revenue) " +
      "and a further 32% YoY to ₩3.26bn in H1 2026. OWNERS (FY2025 audit): a company, (주)편강 (Pyunkang; " +
      "no English name in the filings), 40.21%, another company ((주)브리드비인터내셔널) 30.56%, a co-CEO " +
      "(김동환) 11.70%, Silicon2 10.00%, the other co-CEO (김동근) 5.65%, another individual 1.88%. LINEAGE: the Pyunkang Korean-medicine clinic " +
      "(편강한의원; an individual business of 서효석, BRN 214-96-04326) is NOT the brand owner, but IP and " +
      "branding tie the brand to it. The largest shareholder, (주)편강, holds the clinic's own service " +
      "mark (편강한의원, reg. 41-0092477, filed by 서효석) and the marks for its herbal remedy (편강탕), and " +
      "the clinic's website lists Pyunkang Yul (편강율) as a family site. Who controls (주)편강 is not " +
      "established. There is no legal entity called '(주)편강율'; Pyunkang Yul is a brand.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [{ brand: "Pyunkang Yul", brandJa: "ピョンガンユル", brandKo: "편강율", confidence: "verified" }],
    readThrough: [
      {
        companyId: "silicon2", relation: "equity_stake", stakePct: 10.0, consolidated: false,
        brands: ["Pyunkang Yul"], from: "2017-12-20",
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Silicon2 H1 2026 half-year report (반기보고서, DART 20260814003895): equity-investment table " +
          "(타법인출자 현황) and consolidated note 10",
        note:
          "8,889 shares bought for ₩300.0m (contract 2017-12-15, acquisition 2017-12-20); 10.00% through " +
          "2026-06-30, with no additions since. Equity-method carrying value ₩1.385bn at 2026-06-30 (₩1.361bn " +
          "at Q1). Equity-accounted despite being under 20%, because Pyunkang depends heavily on sales to " +
          "Silicon2 and a Silicon2 executive serves as its officer (Silicon2 note 10 (*1)). Immaterial to " +
          "Silicon2.",
      },
      {
        companyId: "silicon2", relation: "distributor", brands: ["Pyunkang Yul"],
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Pyunkang FY2025 audit report (감사보고서) note 12; Silicon2 FY2025 annual report (사업보고서) note 36 " +
          "and H1 2026 half-year report (반기보고서) note 35",
        note:
          "Silicon2 bought ₩9.57bn in FY2025 (~26% of Pyunkang revenue; ₩13.76bn in FY2024) and ₩3.26bn in " +
          "H1 2026 — the identical ₩9,569,771,039 appears in both companies' filings. Flows through " +
          "Silicon2's revenue line.",
      },
    ],
  },
  {
    id: "oneand",
    nameKo: "주식회사 원앤드",
    nameEn: "ONEAND CO., LTD.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 (신우회계법인, filed 2026-04-03).
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260403001944",
    // AN OPERATING LOSS HIDDEN BY A ONE-OFF GAIN, and a distributor that takes
    // 87% of revenue: the equity stake is the smaller of Silicon2's two links
    // to this brand.
    revenueNote:
      "FY2025 revenue ₩14.33bn (FY2024 ₩14.50bn) with an operating LOSS of ₩0.67bn (FY2024 profit " +
      "₩1.82bn). Net income of ₩2.59bn comes only from a one-off ₩4.06bn gain on disposal of PP&E. H1 2026 " +
      "revenue ₩6.05bn (−9% YoY), net loss ₩74m. Silicon2 bought ₩12.43bn in FY2025, 87% of revenue, and " +
      "both companies' filings give the same figure; in practice heimish is a Silicon2-distributed brand. " +
      "Owners (FY2025 audit): the CEO (채호병) 45.52%, Silicon2 24.10%, other individuals 30.38%. Silicon2 is " +
      "the only company named on the roster, though the related-party note also lists BSHR " +
      "(㈜비에스에이치알) as a shareholder. In FY2025 Oneand converted a ₩2.16bn loan into equity of DOA " +
      "(㈜디오에이), lifting its stake from 10% to 40% (carried at cost ₩2.54bn; DOA's FY2025 revenue " +
      "₩12.93bn). What DOA sells is not established. All Clean Balm is the hero SKU.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "heimish", brandJa: "ヘイミッシュ", brandKo: "헤이미쉬", confidence: "verified",
        note:
          "KIPRIS class 03: heimish reg. 40-1595959 is held by Oneand (주식회사 원앤드). The seller of record " +
          "on eheimish.com is Oneand, BRN 152-81-00033, CEO (대표: 채호병), the same BRN DART and Silicon2's " +
          "filings give.",
      },
    ],
    readThrough: [
      {
        // `from` is the first acquisition date Silicon2's 타법인출자 table
        // records; the old "-01" day was a month-precision placeholder.
        companyId: "silicon2", relation: "equity_stake", stakePct: 24.1, consolidated: false,
        brands: ["heimish"], from: "2016-03-11",
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Silicon2 H1 2026 half-year report (반기보고서, DART 20260814003895): equity-investment table " +
          "(타법인출자 현황) and consolidated note 10",
        note:
          "80,000 shares under a 2016-03-10 subscription (₩400m in total; first acquisition recorded " +
          "2016-03-11); the share count has not changed since. 24.10% of Oneand's 332,000 common shares. " +
          "Some Silicon2 filings in 2021–23 print 23.39% instead: 80,000 of 342,000, which counts the " +
          "10,000 Oneand preferred shares retired in 2023. Silicon2's audited equity-method pickup used " +
          "24.10% throughout, so this is a basis difference, not a dilution. Equity-method carrying value " +
          "₩1.095bn at 2026-06-30. Oneand paid Silicon2 a ₩96m dividend in FY2025.",
      },
      {
        companyId: "silicon2", relation: "distributor", brands: ["heimish"],
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Oneand FY2025 audit report (감사보고서) note 15; Silicon2 FY2025 annual report (사업보고서) note 36 " +
          "and H1 2026 half-year report (반기보고서) note 35",
        note:
          "₩12.43bn of Oneand's ₩14.33bn FY2025 revenue (87%) was sold to Silicon2 — the identical " +
          "₩12,434,229,185 appears in both companies' filings; ₩5.09bn of ₩6.05bn in H1 2026 (84%). Flows " +
          "through Silicon2's revenue line, the larger of the two links.",
      },
    ],
  },
  {
    id: "benton",
    nameKo: "주식회사 벤튼",
    nameEn: "Benton Inc.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // Seller-of-record footer: Benton files nothing on DART, and the Korean
    // store loads its footer by script.
    source: "https://bentoncosmetics.com/",
    revenueNote:
      "Korean name is 벤튼 (not 벤톤). Private and files nothing on DART; figures come from Silicon2's " +
      "associate note. FY2025 revenue ₩12.22bn (FY2024 ₩12.97bn, FY2023 ₩12.64bn), net loss ₩333m " +
      "(FY2024 loss ₩507m). H1 2026 revenue ₩5.98bn (−4% YoY), net income ₩333m. Seller of record: Benton " +
      "Inc., BRN 463-88-00529 (the BRN Silicon2's filings give for Benton, 주식회사 벤튼); the footer " +
      "romanises the " +
      "owner as LEE JANG WON. Silicon2 bought ₩1.82bn in FY2025 (~15% of revenue) and ₩1.07bn in H1 2026.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "BENTON", brandJa: "ベントン", brandKo: "벤튼", confidence: "verified",
        note:
          "KIPRIS class 03: BENTON (벤튼) reg. 40-2013531 and BENTON reg. 40-2484501 have Benton (주식회사 " +
          "벤튼) as " +
          "applicant and holder. The original 'Benton' mark, reg. 40-0903817, was filed in 2011 by an " +
          "individual, 이장원, and is now held by the company.",
      },
    ],
    readThrough: [
      {
        // THE PRIOR ERA. This stake was NOT 25% since 2016: Silicon2 held
        // 580,000 shares (22.48% at 2021-01-01) until it bought a second
        // tranche on 2021-01-05. Same era discipline as TOCOBO — a stake
        // change is a fact about a period. `likely`, not `verified`: 22.48% is
        // observed only at 2021-01-01, and Benton's share count in 2016–2020
        // is in no filing read, so the level for those years is inferred.
        companyId: "silicon2", relation: "equity_stake", stakePct: 22.48, consolidated: false,
        brands: ["BENTON"], from: "2016-11-25", to: "2021-01-05",
        confidence: "likely", disclosed: true,
        disclosedIn:
          "Silicon2 Q3 2021 quarterly report (분기보고서): material contracts (주요계약) and equity-investment " +
          "table (타법인출자 현황)",
        note:
          "580,000 shares bought for ₩200.1m (contract 2016-11-18, acquisition 2016-11-25). 22.48% is the " +
          "stake Silicon2 reports at 2021-01-01; Benton's share count in 2016–2020 is not in any filing " +
          "read, so the percentage for those years is inferred, not disclosed.",
      },
      {
        // The CURRENT era dates from the second-tranche contract; the transfer
        // date is not separately disclosed.
        companyId: "silicon2", relation: "equity_stake", stakePct: 25.0, consolidated: false,
        brands: ["BENTON"], from: "2021-01-05",
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Silicon2 H1 2026 half-year report (반기보고서, DART 20260814003895): equity-investment table " +
          "(타법인출자 현황) and consolidated note 10; tranche dates in the Q3 2021 quarterly report's material " +
          "contracts (분기보고서 주요계약)",
        note:
          "645,000 shares (25.00%) since Silicon2 bought 65,000 existing shares for ₩99.9m (board " +
          "resolution 2021-01-04, contract 2021-01-05); flat at 25.00% through 2026-06-30. Total cost " +
          "₩300m; equity-method carrying value ₩273m at 2026-06-30, among the smallest of Silicon2's " +
          "associates. NOT Silicon2's largest brand stake: it holds 30.00% of BE THE SKIN's owner " +
          "(㈜비더스킨) and 25.88% of another brand company (에이드코리아컴퍼니; 31.25% at 2025-12-31).",
      },
      {
        companyId: "silicon2", relation: "distributor", brands: ["BENTON"],
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Silicon2 FY2025 annual report (사업보고서) note 36; H1 2026 half-year report (반기보고서) note 35",
        note:
          "Silicon2 bought ₩1.82bn in FY2025 (~15% of Benton revenue; ₩2.64bn in FY2024) and ₩1.07bn in H1 " +
          "2026 — up 37% YoY, unlike Pyunkang and Oneand. Flows through Silicon2's revenue line.",
      },
    ],
  },
  {
    id: "picton",
    nameKo: "주식회사 픽톤",
    nameEn: "PICTON CO., LTD.",
    listed: false,
    // A change of control to a PE vehicle is not a listing route.
    ipoStatus: "no known plan; PE-controlled since 2025-11-20",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 — the control change and the post-deal holder table.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260331002618",
    // THE ROW MISSED A CHANGE OF CONTROL and misread Silicon2's sale as a
    // standalone decision. The founder sold control to a PE vehicle, and
    // Silicon2 rode that sale with its tag-along for half its shares. The
    // tag-along was optional — Silicon2 chose to use it and gave liquidity as
    // the purpose — so this is neither "forced" nor "a sell-down into the
    // rise". The press names 50–60%; the audited 65.30% governs.
    revenueNote:
      "Founded May 2021. CONTROL CHANGED 2025-11-20: OFP Beauty Holdings (a limited company, 유한회사) " +
      "bought shares from the " +
      "founder and Silicon2, and at 2025-12-31 held 65.30% (879,332 of 1,346,665 shares). The founder-CEO " +
      "(이병훈) kept 20.00% and Silicon2 14.70% (Picton FY2025 audit report). The press ties the vehicle to " +
      "PE firm OceanFront Partners and reports 50–60% for about ₩52bn; the audited 65.30% governs. " +
      "Silicon2's sale rode on the founder's sale: it used its tag-along right for 202,000 of its 400,000 " +
      "shares (₩13.05bn) and kept the rest. It was not a standalone sell-down into the brand's rise. " +
      "FY2025 revenue ₩42.4bn (FY2024 ₩29.3bn). In FY2025 Silicon2 bought ₩34.5bn of goods from Picton, " +
      "about four-fifths of that revenue.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [{ brand: "TOCOBO", brandJa: "トコボ", brandKo: "토코보", confidence: "verified" }],
    readThrough: [
      {
        // THE PRIOR ERA, kept as its own row. `from` on the row below is a
        // stake-CHANGE date, as Benton's current era now is too; Pyunkang's
        // and Oneand's date from when the relationship STARTED. Once
        // `readThroughCovers` began filtering by date, that difference stopped
        // being cosmetic: every as-of date before the cut resolved to NO
        // relation at all, when the truth is a larger one. No `from` here:
        // Silicon2 lists 2021-05-25 as its first acquisition, but it invested
        // in three tranches, so 32.52% was not the level from that date — and
        // an omitted `from` is exactly how "not established" is written.
        //
        // The boundary is the CLOSING (shares moved 2025-11-20), not the
        // 2025-10-17 board resolution — the AMUSE precedent.
        companyId: "silicon2", relation: "equity_stake", stakePct: 32.52, consolidated: false,
        brands: ["TOCOBO"], to: "2025-11-20",
        confidence: "verified", disclosed: true,
        note:
          "The stake until the shares transferred on 2025-11-20 (board resolution 2025-10-17). 32.52% is " +
          "Silicon2's audited figure on a common-share basis: 400,000 of 1,230,000 common shares, excluding " +
          "116,665 RCPS. On all 1,346,665 issued shares it was 29.70%, the same basis as the 14.70% that " +
          "followed, so like for like Silicon2 sold about half its shares. TRAP: Silicon2's periodic " +
          "equity-investment tables (타법인출자 현황; H1 2025 and FY2025) print 500,000 shares (−302,000). Use " +
          "400,000: the disposal " +
          "filing sells 202,000 and leaves 198,000; the same table's carrying amount falls ₩1,000mn → " +
          "₩495mn (49.5% = 198,000/400,000); and 32.52% reconciles only with 400,000. Banked history before " +
          "2025-11-20 must read this stake, not 14.70% and not nothing.",
      },
      {
        companyId: "silicon2", relation: "equity_stake", stakePct: 14.7, consolidated: false,
        brands: ["TOCOBO"], from: "2025-11-20",
        confidence: "verified", disclosed: true,
        disclosedIn:
          "Silicon2 share-disposal decision (타법인주식및출자증권처분결정) 2025-10-17, corrected 2025-10-31 " +
          "and 2025-11-17; FY2025 annual report (사업보고서) note 10; H1 2026 half-year report (반기보고서)",
        source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251117900533",
        note:
          "198,000 shares, 14.70% of 1,346,665. Unchanged at 2026-06-30 per Silicon2's H1 2026 " +
          "half-year report (반기보고서). Silicon2 sold 202,000 of its 400,000 shares under the tag-along right " +
          "in its " +
          "investment agreement when the founder sold control to OFP Beauty Holdings. The board resolved " +
          "on 2025-10-17 and the shares moved on 2025-11-20. Silicon2 still books Picton as an " +
          "equity-method associate below 20%, citing Picton's high sales dependence on Silicon2 and a " +
          "Silicon2 executive appointed as a Picton officer during 2025. The `from` date matters: banked " +
          "history before it must keep reading the larger stake.",
      },
    ],
  },
  {
    id: "getbeauty",
    nameKo: "주식회사 겟뷰티",
    // Two words, as the company writes it (en.miguhara.com footer) and as KIPO
    // records the holder ('Get Beauty Co., Ltd.'). Not a matcher key.
    nameEn: "GET BEAUTY Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The company-operated seller-of-record footer: with no filings, it is the
    // primary identity record.
    source: "https://en.miguhara.com",
    // The old line spoke of "filings", but no filing by the company was found:
    // the BRN pins identity instead, as on the absolv-lab row.
    revenueNote:
      "BRN 144-81-11465; CEO (김기택). No listed stakeholder established: it is absent from Silicon2's full " +
      "equity-investment table (FY2025 and H1 2026), and a DART company-name search (2026-09) found no " +
      "filing by it, so its shareholders are not public. The company writes its English name GET BEAUTY " +
      "CO.,LTD (en.miguhara.com), and KIPO records it as Get Beauty Co., Ltd.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [{ brand: "MIGUHARA", brandKo: "미구하라", confidence: "verified" }],
  },
  {
    id: "the-pure-lab",
    nameKo: "주식회사 더퓨어랩",
    nameEn: "The Pure Lab Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The company-operated seller-of-record page (BRN and CEO).
    source: "https://doctoralthea.co.kr/shopinfo/company.html",
    // A DATE TRAP: the legal entity is from 2025-01 while the brand dates from
    // 2014, and the marks were moved in from earlier holders. Who owns the
    // entity is genuinely unestablished — a search-engine summary's "physical
    // spin-off" claim could not be found in any source it cited, so it is not
    // used.
    revenueNote:
      "Operating company BRN 181-88-03532, CEO (이동훈), established 2025-01. It now holds the Dr.Althea, " +
      "Dear.A and Free Moment trademarks that KIPRIS shows were first filed by JD International " +
      "(제이디인터내셔날), the CEO personally and Remedy Media (레미디미디어), so the brands moved into this entity from " +
      "earlier ones. Any stake an earlier entity holds " +
      "in it is NOT established. No listed stakeholder established: absent from Silicon2's full " +
      "equity-investment table (FY2025, H1 2026) despite the brand's sharp 2025→1Q2026 rise to #3. " +
      "Company-stated brand revenue (careers site, unaudited): ₩48.9bn in 2024, before this entity " +
      "existed (the press has ₩40bn), and about ₩300bn in 2025. A reported ₩1tn sale was officially " +
      "denied in Jan 2026.",
    reviewBy: "2027-06-30",
    channelMateriality: "material",
    channelNote:
      "Its lead brand, Dr.Althea, sells abroad with Amazon among its shelves.",
    brands: [
      {
        brand: "Dr.Althea", brandJa: "ドクターエルシア", brandKo: "닥터엘시아", aliases: ["Dr Althea"], confidence: "verified",
        note: "Official Korean is 닥터엘시아 — '닥터알테아' is a naive transliteration that will miss on matching.",
      },
      {
        // 'Dear.A' normalises to the needle "dear a" (a period is a soft
        // separator). Two short common tokens, so it had the banked-corpus
        // check before shipping, like every new key in this review.
        brand: "Dear.A", brandKo: "디어에이", aliases: ["DearA"], confidence: "verified",
        note:
          "Launched 2021 (company careers-site history). Class-03 marks 4020240164853 (filed by " +
          "JD International, 제이디인터내셔날) and 4020210092532 'DearA' (filed by the CEO, 이동훈), both now held by " +
          "The Pure Lab (더퓨어랩).",
      },
      {
        // An ordinary English phrase, so the Latin name is REAL but denied to
        // the matcher — the Beyond/Real Barrier rule. 프리모먼트 stays a key.
        // `likely`: the marks are the company's, but the brand is absent from
        // its 2026 careers site and rests on one press mention.
        brand: "Free Moment", brandKo: "프리모먼트", neverMatch: ["Free Moment"], confidence: "likely",
        note:
          "Class-03 marks 4020160074944 and 4020230098032, both now held by The Pure Lab (더퓨어랩); the press " +
          "(Hankyung " +
          "2025-07-16) names it as the company's third brand. It is absent from the company's 2026 careers " +
          "site, so it may be dormant.",
      },
    ],
  },
  {
    id: "absolv-lab",
    nameKo: "주식회사 앱솔브랩",
    // The company's own spelling (celimax.com footer, same BRN), which KIPO
    // also records for the holder and every overseas subsidiary carries. Not
    // a matcher key; the slug stays.
    nameEn: "ABSORBLAB Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서, its first audited year (title checked on DART
    // 2026-09-30: '앱솔브랩/감사보고서/2026.04.01').
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260401001983",
    revenueNote:
      "BRN 711-87-00381; founded 2016-07-15. The company writes its own English name as ABSORBLAB " +
      "(celimax.com footer; its overseas subsidiaries are all named Absorblab). Absolv/Absolve/AppSolve " +
      "Lab are the same company. FY2025, its first audited year: revenue ₩174.2bn vs ₩46.2bn unaudited " +
      "FY2024. Common shareholders at 2025-12-31: an individual (배인환) 35.65%, the CEO (김민석) 30.02%, others 34.33%. No corporate holder is " +
      "named, and 3,220 RCPS remain after 10,825 were redeemed in 2025. Explicitly NOT in Silicon2's " +
      "equity-investment table (FY2025, H1 2026).",
    reviewBy: "2027-04-30",
    channelMateriality: "material",
    channelNote:
      "A single-brand company whose celimax sells abroad, with Amazon among its shelves.",
    brands: [{ brand: "celimax", brandJa: "セリマックス", brandKo: "셀리맥스", confidence: "verified" }],
  },

  // ═══ RESOLVED FROM 'PARENT NOT ESTABLISHED' (2026-11-21) ═══════════════════
  // All three were brands under `unresolved-indie`. The brand objects moved with
  // their keys unchanged, so the matcher finds the same titles; only the owner
  // they roll up to changed.
  {
    id: "meditherapy",
    nameKo: "주식회사 메디테라피",
    // A romanisation: no filing gives an English name.
    nameEn: "Meditherapy",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    // The FY2025 감사보고서 (회계법인파인우드, filed 2026-04-10). The brand link is the
    // meditherapy.co.kr seller-of-record footer (same BRN), read 2026-11-10 and 2026-11-21.
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260410001922",
    revenueNote:
      "Founded 2017-08; CEO 이승진; BRN 690-87-00672. The meditherapy.co.kr seller-of-record footer names " +
      "주식회사 메디테라피 with the same BRN. FY2025 revenue ₩92.2bn (FY2024 ₩81.6bn), OP ₩1.8bn (₩10.2bn) — " +
      "standalone K-GAAP audit. The audit names the CEO and 이한승 as its major shareholders (대주주), without " +
      "percentages, and no corporate parent.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "MEDITHERAPY", brandKo: "메디테라피", confidence: "verified",
        note:
          "Its name contains the substring 'thera', which is exactly what produced a false 'Hera' match " +
          "before word-boundary attribution — it is a real and distinct brand, not a parsing artefact.",
      },
    ],
  },
  {
    id: "brand501",
    nameKo: "주식회사 브랜드501",
    // The company's own Latin spelling (brand501.com, drmelaxin.jp).
    nameEn: "BRAND501",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    // `likely`, not `verified`: the audit is read, but it names no brand. The
    // brand link rests on company-operated sites, not on a seller-of-record BRN
    // or a filing.
    confidence: "likely",
    source: "https://brand501.com/",
    revenueNote:
      "Founded 2017-01-11; CEO 유경화, who holds 35.18%, others 64.82% (FY2025 audit, 회계법인마일스톤, DART " +
      "20260414001700). FY2025 revenue ₩233.7bn (FY2024 ₩80.0bn), OP ₩14.2bn (₩2.9bn) — standalone K-GAAP; " +
      "it holds 100% of seven subsidiaries: BRAND501 TW, BRAND501 US, BRAND 501 EU, BRAND 501 UK, " +
      "BRAND501 SG, BRAND501 HK and BRAND 501 JP. The brand link rests on company-operated " +
      "sites, not a filing: brand501.com, at the head-office address the audit gives, names Dr.Melaxin " +
      "(닥터멜락신, launched 2021) as its own " +
      "brand, and the drmelaxin.jp seller notice names 株式会社BRAND501JP with the same CEO.",
    reviewBy: "2027-06-30",
    channelMateriality: "unassessed",
    brands: [{ brand: "Dr.Melaxin", brandKo: "닥터멜락신", confidence: "likely" }],
  },

  {
    id: "laka-cosmetics",
    nameKo: "주식회사 라카코스메틱스",
    // A romanisation: no filing gives an English name.
    nameEn: "Laka Cosmetics",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    // The FY2025 감사보고서 (삼덕회계법인, filed 2026-04-06). The brand link is the
    // laka.co.kr seller-of-record footer (company, CEO, BRN and the audit's head-office
    // address), read 2026-11-21. Kolmar Korea's disposal is its H1 2026 반기보고서
    // (DART 20260814002721, 타법인출자 현황), carried at ₩0 in its Q3 notes (₩2,601m at 2025-12-31)
    // (20261116001508). Goodai's side is its FY2025 연결감사보고서 (20260413002204).
    confidence: "verified",
    source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260406003334",
    revenueNote:
      "Founded 2018-02-02; CEO 이지철. The laka.co.kr seller-of-record footer names (주)라카코스메틱스, CEO " +
      "이지철, BRN 763-87-00999, at the head-office address its audit gives. FY2025 revenue ₩51.5bn (FY2024 " +
      "₩22.9bn), OP ₩5.2bn (₩6.5bn) — standalone K-GAAP audit. Holders at 2025-12-31: 이지철 67.00%, 이동하 " +
      "21.84%, 최봉조 6.16% and Kolmar Korea 5.00% (2,240 shares). Kolmar Korea's H1 2026 report shows those " +
      "2,240 shares disposed of by 2026-06-30, to a buyer it does not name. Goodai Global held 93.62% at " +
      "2024-12-31, as a joint venture it equity-accounted, and sold all of it in 2025 (Goodai's FY2025 audit, " +
      "which does not name the buyer).",
    reviewBy: "2027-04-30",
    channelMateriality: "unassessed",
    brands: [{ brand: "LAKA", brandKo: "라카", confidence: "verified" }],
  },

  // ═══ PARENT GENUINELY UNESTABLISHED ══════════════════════════════════════
  {
    id: "unresolved-indie",
    nameKo: "미확인",
    nameEn: "Parent not established",
    listed: false,
    tier: "brand_owner",
    confidence: "unresolved",
    reviewBy: "2026-12-31",
    revenueNote:
      "Brands with material shelf presence whose corporate parent is NOT established. Deliberately not " +
      "guessed — these render as 'parent not verified' and are excluded from every company roll-up.",
    brands: [
      {
        brand: "B_LAB",
        brandKo: "비랩",
        // The underscore flattens to a space, leaving the filler bigram
        // "b lab" that supplement titles produce by accident ("Vitamin B Lab
        // Tested"). The owner is unresolved anyway, so the Latin key was
        // buying nothing the board could act on.
        neverMatch: ["B_LAB"],
        confidence: "unresolved",
        note: "≥5 candidate entities; 비랩코리아 is a B Corp certifier, not this",
      },
    ],
  },
];

/**
 * QA NOTE — why a brand slot-count is a FLOOR, not a count.
 *
 * A live cross-check against a sell-side tracker on the same date (2026-07-25)
 * showed medicube with 5 US SKUs where this map surfaced 3. Three causes, in
 * descending order of impact — only the last is genuine rank movement:
 *
 *  1. BLIND RANK BANDS (structural, ~40% of the ladder). Amazon server-renders
 *     product detail for only the first ~30 slots of each 50-slot page, so
 *     ranks 31-50 and 81-100 arrive as rank+ASIN with no title. Their #96 SKU
 *     sits there and cannot be seen at all. Fix: an ASIN→brand cache, since an
 *     ASIN seen titled once on ANY node/day can be recognised forever after.
 *  2. MAP COVERAGE GAPS. Dr.Melaxin (#77) and NOONI (#79) were titled, visible
 *     and K-beauty — but absent from this file, so they were not counted. Fix:
 *     keep sweeping the visible band for unmapped Korean brands.
 *  3. GENUINE RANK MOVEMENT (small). Their #58 → our #55, their #82 → our #80;
 *     ordinary intraday drift.
 *
 * Corollary: a rank-weighted "share" computed off a partially-visible ladder is
 * not comparable across trackers unless the node AND the visible depth match.
 */
