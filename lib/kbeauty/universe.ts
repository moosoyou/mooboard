import type { Company } from "./types";

/**
 * K-beauty coverage universe — DATA.
 *
 * Kept as a git-reviewable TS file rather than a table: ~20 companies that
 * change on corporate actions, not on a schedule, where every edit deserves a
 * diff and a source. The engine that reads it lives in ./bridge.ts.
 *
 * This map exists to answer one question the shelf data cannot: whose P&L does
 * a product's ranking land in? It is the JOIN KEY for brand/company roll-ups of
 * Amazon Top-100 rankings — not a product in itself.
 *
 * CONFIDENCE IS LOAD-BEARING, NOT DECORATION:
 *   verified   — checked against a primary/reliable source in an adversarial pass
 *   likely     — multiple consistent secondary sources, no primary read
 *   uncertain  — believed true but materially unconfirmed, or sources conflict
 *   unresolved — genuinely not established; the UI must say so, never guess
 *
 * TWO STANDING TRAPS this file guards, both of which bite the same way:
 *  · OPCO vs HOLDCO. Amorepacific Holdings (002790) is NOT a wrapper around
 *    Amorepacific (090430) — it holds only ~38.1% of the opco's voting equity
 *    AND directly owns five operating companies the opco does not touch.
 *    Likewise Kolmar Holdings (024720) reaches Yonwoo only through Kolmar
 *    Korea (161890). Key on the numeric ticker, never on the name.
 *  · CONSOLIDATION vs ECONOMICS. A brand can be 100% consolidated into a
 *    parent's revenue while roughly half its profit belongs to minorities
 *    (Goodai/Craver). Revenue consolidation and economic ownership are
 *    different questions; conflating them mis-models the equity.
 */

/** Last full review of this map. Rendered in the panel header. */
export const UNIVERSE_REVIEWED_ON = "2026-07-25";

export const KBEAUTY_COMPANIES: Company[] = [
  // ─── Tier 1: core coverage ───────────────────────────────────────────────
  {
    id: "apr",
    nameKo: "주식회사 에이피알",
    nameEn: "APR Co., Ltd.",
    ticker: "278470.KS",
    listed: true,
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    source: "https://apr-in.com",
    revenueNote:
      "KOSPI since IPO 2024-02-27; never KOSDAQ. medicube is an IN-HOUSE brand line of the listed " +
      "entity — no separate legal entity, no minority stake, no consolidation date. 5:1 stock split " +
      "effective 2024 (par ₩500→₩100), so any pre-Q4-2024 per-share figure is on a 5x-different basis. " +
      "Corporate site is apr-in.com — aprbeauty.com is an UNRELATED Toronto contract manufacturer.",
    reviewBy: "2026-10-31",
    brands: [
      {
        brand: "medicube",
        brandKo: "메디큐브",
        aliases: ["medicube AGE-R", "메디큐브", "에이지알"],
        confidence: "verified",
        note: "In-house brand line since 2016-07; the dominant revenue driver and top K-beauty brand on Amazon US",
      },
      { brand: "APRILSKIN", brandKo: "에이프릴스킨", confidence: "verified" },
      { brand: "forment", brandKo: "포멘트", confidence: "verified" },
      { brand: "glam.d", brandKo: "글램디", confidence: "verified" },
      { brand: "NERDY", brandKo: "널디", confidence: "verified", note: "Fashion; APR Fashion absorb-merged 2021-06-30" },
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
    source: "https://comp.fnguide.com/SVO2/ASP/SVD_Main.asp?gicode=A483650",
    revenueNote:
      "KOSPI listed 2025-05-22. FY2024 revenue ₩309.1bn, OP ₩59.8bn; overseas 45% of sales (2024, " +
      "from 20% in 2023). RENAMED from 주식회사 비모뉴먼트 (B Monument) on 2024-07-17 — any pre-2024 " +
      "record carries the old name, so screen on 483650. Founder stake drifting down (~39.2% → ~28.9% " +
      "by Apr 2026) via on-market sales for tax; an overhang story, NOT a change of control.",
    reviewBy: "2026-10-31",
    brands: [
      {
        brand: "d'Alba",
        brandKo: "달바",
        aliases: ["dalba", "d'alba Piedmont", "달바 피에몬테"],
        confidence: "verified",
        source: "https://ko.wikipedia.org/wiki/달바글로벌",
        note: "Piedmont White Truffle First Spray Serum is the flagship SKU across US/UK/DE/ES",
      },
    ],
  },
  {
    id: "amorepacific",
    nameKo: "주식회사 아모레퍼시픽",
    nameEn: "Amorepacific Corporation",
    ticker: "090430.KS",
    listed: true,
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    revenueNote:
      "The OPCO, KOSPI since 2006-06-29 — this is the cosmetics exposure, not the holdco. " +
      "Innisfree / Etude / espoir / Amos / Osulloc are NOT here; they sit directly under " +
      "Amorepacific Holdings (002790).",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "Laneige", brandKo: "라네즈", confidence: "verified", note: "Cosmetics division; largest overseas brand" },
      {
        brand: "Illiyoon",
        brandKo: "일리윤",
        aliases: ["일리윤"],
        confidence: "verified",
        note: "Daily Beauty division — same P&L as Laneige but different margin structure and demand drivers",
      },
      { brand: "Sulwhasoo", brandKo: "설화수", confidence: "verified" },
      { brand: "Hera", brandKo: "헤라", confidence: "verified" },
      { brand: "IOPE", brandKo: "아이오페", confidence: "verified" },
      { brand: "Mamonde", brandKo: "마몽드", confidence: "verified" },
      { brand: "AESTURA", brandKo: "에스트라", confidence: "verified" },
      { brand: "Ryo", brandKo: "려", confidence: "likely" },
      { brand: "Mise-en-scène", brandKo: "미쟝센", confidence: "likely" },
      { brand: "Happy Bath", brandKo: "해피바스", confidence: "likely" },
      {
        brand: "COSRX",
        brandKo: "코스알엑스",
        aliases: ["cosrx"],
        stakePct: 90.2,
        consolidated: true,
        from: "2024-01-01",
        confidence: "verified",
        note:
          "90.2% as of 2024-12-31 (audited). Do NOT use the 93.2% figure — that is an SPA-basis number " +
          "including a 48,000-share tranche whose payment is deferred to 2030-04-30. Post-2024 stake " +
          "unverified. Held via the OPCO 090430. Because 002790 consolidates 090430, 100% of COSRX " +
          "revenue also appears in the holdco top line; the ~38% look-through applies to net income " +
          "attributable to owners, below the line.",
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
    revenueNote:
      "RENAMED from 아모레퍼시픽그룹 (Amorepacific Group) in 2025 — vendors are inconsistent on the string, " +
      "so key on 002790. Pure holding company: holds ~38.1% of 090430's voting equity AND directly owns " +
      "the five operating companies below. Neither ticker is a subset of the other.",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "Innisfree", brandKo: "이니스프리", stakePct: 90.4, consolidated: true, confidence: "verified" },
      { brand: "Etude", brandKo: "에뛰드", stakePct: 100, consolidated: true, confidence: "verified" },
      { brand: "espoir", brandKo: "에스쁘아", stakePct: 100, consolidated: true, confidence: "verified" },
      { brand: "Amos Professional", brandKo: "아모스프로페셔널", stakePct: 100, consolidated: true, confidence: "verified" },
      { brand: "Osulloc", brandKo: "오설록", stakePct: 100, consolidated: true, confidence: "verified" },
    ],
  },
  {
    id: "goodai-global",
    nameKo: "주식회사 구다이글로벌",
    nameEn: "GOODAI GLOBAL INC.",
    listed: false,
    ipoStatus: "IPO preparing — preliminary review not yet filed",
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    source: "https://goodai-global.com/en/company/intro",
    revenueNote:
      "English legal name is GOODAI GLOBAL — 'Gudai' is an ad-hoc romanization that will MISS on entity " +
      "matching. Unlisted: underwriters mandated Feb 2026 (Mirae Asset lead; NH, Citi, Morgan Stanley " +
      "co-leads), KRX preliminary review NOT filed as of 2026-07-25, filing expected ~Q3 2026, KOSPI " +
      "debut targeted early 2027, with a listing backstop of ~Aug 2028 from the Aug-2025 CB covenant. " +
      "IPO chatter ~₩10tn vs the ₩4.4tn post-money PE actually paid in Aug 2025 — treat 10tn as " +
      "aspiration, not a marked price. FY2025 consolidated revenue ₩1.4717tn vs ₩330.8bn prior — the " +
      "~4.5x is M&A consolidation, NOT organic growth. Also owns Skinfood 99.95%, Seorin 100%. " +
      "LAKA is NO LONGER a Goodai brand (control sold, completed Aug 2025).",
    reviewBy: "2026-10-31",
    brands: [
      {
        brand: "Beauty of Joseon",
        brandKo: "조선미녀",
        aliases: ["beautyofjoseon", "beauty of joseon"],
        confidence: "verified",
        note: "The original in-house brand; a top-selling K-beauty brand on Amazon US",
      },
      {
        brand: "TIRTIR",
        brandKo: "티르티르",
        stakePct: 75,
        consolidated: true,
        from: "2025-03-01",
        confidence: "uncertain",
        note:
          "TWO transactions — the seam matters. Apr 2024: ~49.98% acquired but NOT consolidated " +
          "(jointly-controlled entity, equity method), so FY2024 Goodai revenue contains ZERO TIRTIR. " +
          "Mar 2025: remaining stake acquired, consolidation begins — this is the date used here. " +
          "Final stake CONFLICTS across sources (75% vs 100%) and is unresolved without the DART filing.",
      },
      { brand: "Skinfood", brandKo: "스킨푸드", stakePct: 99.95, consolidated: true, confidence: "likely" },
    ],
  },
  {
    id: "craver",
    nameKo: "주식회사 크레이버코퍼레이션",
    nameEn: "Craver Corporation",
    listed: false,
    ipoStatus: "no known independent plan — would reach markets via the Goodai IPO",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "SKIN1004's actual owner. Goodai does NOT hold it directly — the chain is Goodai → 티엠뷰티 " +
      "TM Beauty (consortium SPC) → Craver → SKIN1004. SPA Aug 2024, closing 2024-12-28, ₩245.6bn for " +
      "85% of Craver (beware English feeds mistranslating 2,456억원 as '2.456 trillion' — a 10x error). " +
      "TM Beauty's stake in Craver rose 85.37% → 97.29% (reported 2026-05-22). Goodai's stake in TM " +
      "Beauty was only 24.21% at end-2024, rising to 53.21% at end-2025 under the shareholders' " +
      "agreement — so Goodai's LOOK-THROUGH economic interest is ~20.7% then ~51.8%, NOT 85%. Craver " +
      "is nonetheless fully consolidated into Goodai, so 100% of SKIN1004 revenue hits Goodai's top " +
      "line while roughly half the profit is minority interest. The historic operating entity " +
      "주식회사 스킨천사 was absorb-merged into Craver effective 2025-03-31 and no longer exists.",
    reviewBy: "2026-10-31",
    brands: [
      {
        brand: "SKIN1004",
        aliases: ["skin1004", "스킨1004"],
        confidence: "verified",
        note: "Brand of Craver; '1004' reads as 천사/angel in Korean. Do not map to the defunct 스킨천사 entity.",
      },
    ],
  },

  // ─── Other listed brand owners ───────────────────────────────────────────
  {
    id: "lg-hnh",
    nameKo: "주식회사 엘지생활건강",
    nameEn: "LG H&H",
    ticker: "051900.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    revenueNote: "Three divisions (beauty / HDB / refreshment) — cosmetics is only part of the P&L",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "The History of Whoo", brandKo: "후", confidence: "likely" },
      { brand: "Su:m37", brandKo: "숨37", confidence: "likely" },
      { brand: "O HUI", brandKo: "오휘", confidence: "likely" },
      { brand: "belif", brandKo: "빌리프", confidence: "likely" },
      { brand: "CNP", brandKo: "CNP차앤박", confidence: "likely" },
      { brand: "The Face Shop", brandKo: "더페이스샵", confidence: "likely" },
      { brand: "VDL", confidence: "uncertain" },
      { brand: "Dr.Groot", brandKo: "닥터그루트", confidence: "uncertain" },
      { brand: "The Creme Shop", confidence: "uncertain", note: "US acquisition — date unconfirmed" },
    ],
  },
  {
    id: "clio",
    nameKo: "주식회사 클리오",
    nameEn: "Clio Cosmetics",
    ticker: "237880.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "CLIO", brandKo: "클리오", confidence: "likely" },
      { brand: "Peripera", brandKo: "페리페라", confidence: "likely" },
      { brand: "goodal", brandKo: "구달", confidence: "likely", note: "Distinct from GOODAI GLOBAL — different company entirely" },
      { brand: "Dermatory", brandKo: "더마토리", confidence: "uncertain" },
    ],
  },
  {
    id: "manyo",
    nameKo: "주식회사 마녀공장",
    nameEn: "Manyo Factory",
    ticker: "439090.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "uncertain",
    reviewBy: "2026-10-31",
    brands: [{ brand: "ma:nyo", brandKo: "마녀공장", aliases: ["manyo", "manyo factory"], confidence: "likely" }],
  },
  {
    id: "vt",
    nameKo: "주식회사 브이티",
    nameEn: "VT Corp",
    ticker: "018290.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "uncertain",
    revenueNote: "Diversified issuer — cosmetics is one of several segments, so exposure is partial",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "VT Cosmetics", brandKo: "브이티코스메틱", aliases: ["VT", "VT Reedle Shot"], consolidated: true, confidence: "uncertain" },
    ],
  },
  {
    id: "able-cnc",
    nameKo: "주식회사 에이블씨엔씨",
    nameEn: "Able C&C",
    ticker: "078520.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "uncertain",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "MISSHA", brandKo: "미샤", confidence: "likely" },
      { brand: "A'PIEU", brandKo: "어퓨", confidence: "likely" },
    ],
  },
  {
    id: "ifamily-sc",
    nameKo: "주식회사 아이패밀리에스씨",
    nameEn: "iFamily SC",
    ticker: "114840.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "uncertain",
    reviewBy: "2026-10-31",
    brands: [{ brand: "rom&nd", brandKo: "롬앤", aliases: ["romand"], confidence: "likely" }],
  },

  // ─── ODM / OEM — how private-brand momentum becomes tradable ─────────────
  {
    id: "cosmax",
    nameKo: "주식회사 코스맥스",
    nameEn: "Cosmax",
    ticker: "192820.KS",
    listed: true,
    tier: "odm_oem",
    confidence: "likely",
    revenueNote: "Global #1 cosmetics ODM; indie/export brands are a large share of the order book",
    reviewBy: "2026-10-31",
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
    revenueNote:
      "The OPCO. Owns Yonwoo 연우 100% (packaging; formerly KOSDAQ 115960, DELISTED Feb 2024 via share " +
      "exchange — carry no live ticker for it). Kolmar Holdings (024720) reaches Yonwoo only through " +
      "its stake in 161890; sources placing Yonwoo directly under the holdco are imprecise.",
    reviewBy: "2026-10-31",
    brands: [],
  },
  {
    id: "cosmecca",
    nameKo: "주식회사 코스메카코리아",
    nameEn: "Cosmecca Korea",
    ticker: "241710.KQ",
    listed: true,
    tier: "odm_oem",
    confidence: "likely",
    revenueNote: "Owns Englewood Lab (US manufacturing)",
    reviewBy: "2026-10-31",
    brands: [],
  },
  {
    id: "cnc-intl",
    nameKo: "주식회사 씨앤씨인터내셔널",
    nameEn: "C&C International",
    ticker: "352480.KQ",
    listed: true,
    tier: "odm_oem",
    confidence: "uncertain",
    revenueNote: "Colour-cosmetics ODM",
    reviewBy: "2026-10-31",
    brands: [],
  },

  // ─── Distribution / export ───────────────────────────────────────────────
  {
    id: "silicon2",
    nameKo: "주식회사 실리콘투",
    nameEn: "Silicon2",
    ticker: "257720.KQ",
    listed: true,
    tier: "distributor",
    confidence: "verified",
    revenueNote:
      "Operates StyleKorean. NOT a US story — Q3 2025 mix was Europe 34.0% > North America 24.3% > " +
      "Asia 17.7% > Middle East 10.2%, with Europe guided toward ~47% of 2026. Its US book is " +
      "CUSTOMER-concentrated (iHerb alone is >half of US revenue), and Amazon contribution is close to " +
      "ZERO — it exited Amazon's low-margin fulfilment business. So it is NOT a clean read-through for " +
      "Amazon shelf signals. Live risk: Goodai — its largest customer at 23.6% of Q3 2025 revenue — " +
      "acquired Hansung USA (announced 2026-02-03), the disintermediation bear case.",
    reviewBy: "2026-10-31",
    brands: [],
  },

  // ─── Private brand owners ────────────────────────────────────────────────
  {
    id: "the-founders",
    nameKo: "주식회사 더파운더즈",
    nameEn: "The Founders Inc.",
    listed: false,
    ipoStatus: "no known plan — publicly denied Aug 2025, no underwriter appointed",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "~100% held by co-CEOs 이선형 / 이창주. Nothing to consolidate into any listed vehicle. " +
      "REVERSE-DIRECTION TRAP: in Aug 2025 The Founders BOUGHT ~1% of HK-listed distributor YesAsia — " +
      "that is Anua's owner investing OUT, not Anua becoming listed. Its manufacturing ODM is " +
      "UNRESOLVED and deliberately not guessed.",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "Anua", brandKo: "아누아", confidence: "verified", note: "Major Amazon US presence; owner privately held" },
    ],
  },
  {
    id: "biodance",
    nameKo: "주식회사 바이오던스",
    nameEn: "Biodance",
    listed: false,
    ipoStatus: "no confirmed filing",
    tier: "brand_owner",
    confidence: "uncertain",
    reviewBy: "2026-10-31",
    brands: [{ brand: "BIODANCE", brandKo: "바이오던스", confidence: "uncertain" }],
  },

  // ─── Parent genuinely unestablished — rendered, never guessed ────────────
  {
    id: "unresolved-indie",
    nameKo: "미확인",
    nameEn: "Parent not established",
    listed: false,
    tier: "brand_owner",
    confidence: "unresolved",
    reviewBy: "2026-08-31",
    revenueNote:
      "Holding row for brands with material Amazon presence whose corporate parent has NOT been " +
      "verified. Deliberately not guessed — these render as 'parent not verified' and are excluded " +
      "from every company roll-up until resolved.",
    brands: [
      { brand: "Round Lab", brandKo: "라운드랩", confidence: "unresolved" },
      { brand: "numbuzin", brandKo: "넘버즈인", confidence: "unresolved" },
      { brand: "TORRIDEN", brandKo: "토리든", confidence: "unresolved" },
      { brand: "mixsoon", brandKo: "믹순", confidence: "unresolved" },
      { brand: "Isntree", brandKo: "이즌트리", confidence: "unresolved" },
      { brand: "Abib", brandKo: "아비브", confidence: "unresolved" },
      { brand: "SOME BY MI", brandKo: "썸바이미", confidence: "unresolved" },
      { brand: "LAKA", brandKo: "라카", confidence: "unresolved", note: "Sold out of Goodai, completed Aug 2025; new owner not established here" },
    ],
  },
];
