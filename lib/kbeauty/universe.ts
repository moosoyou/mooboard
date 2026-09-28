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
 * FOUR STANDING TRAPS this file encodes (each cost a real correction):
 *  · OPCO vs HOLDCO — Innisfree/Etude/espoir/Amos/Osulloc are held DIRECTLY by
 *    Amorepacific Holdings (002790). A 090430 holder gets ZERO of them. Vendor
 *    profiles routinely get this wrong.
 *  · CONSOLIDATION vs ECONOMICS — Craver consolidates into Goodai (100% of
 *    SKIN1004 revenue) while Goodai's look-through economic interest is ~46%.
 *    COUNT THE LEVELS BEFORE MULTIPLYING: this read ~52% until a Japanese
 *    holdco was found sitting in the middle of the chain. The arithmetic was
 *    never wrong; the chain was.
 *  · CONSOLIDATION DATES are modelling landmines — TIRTIR contributed ZERO to
 *    Goodai FY2024 (equity method until Mar 2025); COSRX is an 8-month FY2024
 *    stub. Any YoY spanning those dates is inorganic.
 *  · ODM LINKS ARE NOT OWNERSHIP — they capture manufacturing margin, are
 *    almost never exclusive, and must never be presented as a parent.
 */

/** Last full review of this map. Rendered in the panel header. */
export const UNIVERSE_REVIEWED_ON = "2026-09-20";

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
    revenueNote:
      "KOSPI since IPO 2024-02-27; never KOSDAQ. medicube is an in-house brand line — no separate " +
      "entity, no stake, no consolidation date. 5:1 split effective 2024, so pre-Q4-2024 per-share " +
      "figures are on a 5x basis. Corporate site apr-in.com — aprbeauty.com is an UNRELATED Toronto firm.",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "medicube holds 60+ listings across all six marketplaces; the densest read on the board.",
    brands: [
      { brand: "medicube", brandJa: "メディキューブ", brandKo: "메디큐브", aliases: ["medicube AGE-R", "AGE-R", "에이지알"], confidence: "verified" },
      { brand: "APRILSKIN", brandJa: "エイプリルスキン", brandKo: "에이프릴스킨", confidence: "verified" },
      { brand: "forment", brandKo: "포멘트", confidence: "verified" },
      { brand: "glam.D", brandKo: "글램디", confidence: "verified" },
      { brand: "NERDY", brandKo: "널디", confidence: "verified" },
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
      "KOSPI listed 2025-05-22. FY2024 revenue ₩309.1bn, OP ₩59.8bn; overseas 45% of sales. Renamed " +
      "from 비모뉴먼트 B Monument 2024-07-17 — screen on 483650, not the name. Founder stake drifting " +
      "~39.2% → ~28.9% (Apr 2026) on tax sales: an overhang story, not a change of control.",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "d'Alba charted every observed Spanish day at best rank #1, and holds Germany too.",
    brands: [
      { brand: "d'Alba", brandJa: "ダルバ", brandKo: "달바", aliases: ["dalba", "d'alba Piedmont"], confidence: "verified" },
      { brand: "d'Alba Signature", confidence: "likely" },
      { brand: "Veganery", confidence: "likely" },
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
    revenueNote:
      "The OPCO (KOSPI 2006-06-29). Innisfree / Etude / espoir / Amos / Osulloc are NOT here — they " +
      "sit directly under Holdings 002790.",
    parent: {
      companyId: "amorepacific-holdings",
      stakePct: 38.1,
      consolidated: true,
      confidence: "verified",
      note:
        "Holdings reports 100% of this opco's revenue — and of COSRX's — in its top line; the 38.1% " +
        "applies only to net income attributable to owners. A view of 002790 that omits this chain " +
        "silently drops every brand below it.",
    },
    channelMateriality: "minor",
    channelNote:
      "Only COSRX has ever charted, and only in Germany. The group's volume runs through China, " +
      "duty-free and Olive Young, so an empty Amazon row here is the wrong channel, not weakness.",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "Laneige", brandJa: "ラネージュ", brandKo: "라네즈", confidence: "verified", note: "Cosmetics division" },
      { brand: "Illiyoon", brandJa: "イリユン", brandKo: "일리윤", confidence: "verified", note: "Daily Beauty division — different margin structure from Cosmetics" },
      { brand: "Sulwhasoo", brandJa: "ソルファス", brandKo: "설화수", confidence: "verified" },
      { brand: "Hera", brandKo: "헤라", confidence: "verified" },
      { brand: "IOPE", brandJa: "アイオペ", brandKo: "아이오페", confidence: "verified" },
      { brand: "Mamonde", brandKo: "마몽드", confidence: "verified" },
      { brand: "AESTURA", brandKo: "에스트라", confidence: "verified" },
      { brand: "Primera", brandKo: "프리메라", confidence: "likely" },
      { brand: "Hanyul", brandKo: "한율", confidence: "likely" },
      { brand: "LABO-H", brandKo: "라보에이치", confidence: "likely" },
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
      { brand: "Happy Bath", brandKo: "해피바스", confidence: "verified" },
      { brand: "Tata Harper", confidence: "likely", note: "US acquisition, 100%" },
      {
        brand: "COSRX", brandJa: "コスアールエックス",
        brandKo: "코스알엑스",
        stakePct: 90.2,
        consolidated: true,
        from: "2024-05-01",
        confidence: "verified",
        note:
          "90.2% audited at 2024-12-31 (39.4% → 90.2%; control 2024-04-30). Do NOT use the press 93.2% " +
          "— that is gross SPA basis. FY2024 is an 8-MONTH STUB (rev ₩389.4bn) vs COSRX full-year " +
          "₩589.8bn, so any YoY spanning Q2 2024 is inorganic. A ₩147.1bn payment obligation on 9.46% " +
          "was deferred to 2030-04-30. Post-2024 stake unverified.",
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
      "Renamed from 아모레퍼시픽그룹 in 2025; ticker unchanged — key on the number. Holds 38.1% of 090430 " +
      "but CONSOLIDATES it, so 100% of opco (and COSRX) revenue appears in its top line; the ~38% " +
      "applies only to net income attributable to owners. Also owns the five subs below outright.",
    reviewBy: "2026-10-31",
    channelMateriality: "minor",
    channelNote:
      "Reaches the shelf only through the opco and Innisfree's Japanese slots; the holdco's own read is indirect.",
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
      { brand: "Osulloc", brandKo: "오설록", stakePct: 100, consolidated: true, confidence: "verified" },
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
    revenueNote: "Three divisions (Beauty / HDB / Refreshment) — cosmetics is only part of the P&L",
    reviewBy: "2026-10-31",
    channelMateriality: "minor",
    channelNote:
      "Not one of its fourteen brands has charted in 57 observed days. Its volume is China, duty-free and Olive Young; the Amazon ladder is the wrong lens for this ticker.",
    brands: [
      { brand: "The History of Whoo", brandJa: "ドフー", brandKo: "후", confidence: "verified" },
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
        confidence: "likely",
      },
      { brand: "Isa Knox", brandKo: "이자녹스", confidence: "likely" },
      { brand: "CARE ZONE", brandKo: "케어존", confidence: "likely" },
      { brand: "hince", brandJa: "ヒンス", brandKo: "힌스", stakePct: 75, consolidated: true, confidence: "verified", note: "via 비바웨이브 Viva Wave" },
      { brand: "The Creme Shop", stakePct: 100, consolidated: true, from: "2025-01-01", confidence: "verified", note: "65% → 100% in 2025" },
      { brand: "Dr.Groot", brandKo: "닥터그루트", confidence: "verified", note: "HDB division" },
      { brand: "Physiogel", brandKo: "피지오겔", confidence: "likely", note: "Asia + North America rights only" },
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
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [
      { brand: "CLIO", brandJa: "クリオ", brandKo: "클리오", confidence: "verified" },
      { brand: "peripera", brandJa: "ペリペラ", brandKo: "페리페라", confidence: "verified" },
      { brand: "goodal", brandJa: "グーダル", brandKo: "구달", confidence: "verified", note: "NOT related to GOODAI GLOBAL — different company" },
      { brand: "Dermatory", brandKo: "더마토리", confidence: "verified" },
      { brand: "Twinkle Pop", confidence: "likely" },
      { brand: "healing bird", confidence: "likely" },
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
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [
      {
        brand: "AMUSE",
        brandKo: "어뮤즈",
        stakePct: 100,
        consolidated: true,
        from: "2022-08-02",
        // Bite Beauty's "Amuse Bouche" lipstick line persists on Amazon
        // through resellers, and the word is ordinary French besides.
        neverMatch: ["AMUSE"],
        confidence: "verified",
        note: "₩71.3bn; prior owner Snow Corp (NAVER)",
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
    revenueNote: "Listco 51.87% owned by 케이뷰티홀딩스 (KL&Partners PEF), closed 2025-04-30",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [
      { brand: "ma:nyo", brandJa: "マニョ", brandKo: "마녀공장", aliases: ["manyo", "manyo factory"], confidence: "verified" },
      { brand: "Our Vegan", confidence: "likely" },
    ],
  },
  {
    id: "able-cnc",
    nameKo: "주식회사 에이블씨엔씨",
    nameEn: "Able C&C",
    ticker: "078520.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    revenueNote: "KOSDAQ 2005 → KOSPI 2011. IMM PE control.",
    reviewBy: "2026-10-31",
    channelMateriality: "minor",
    channelNote:
      "MISSHA charts in the banked ladders, so the channel is not absent — but Able C&C sells primarily " +
      "through Korean offline stores, China and Japan drugstore distribution, and Amazon is a small slice " +
      "of that. A shelf move here is not a P&L move.",
    brands: [
      { brand: "MISSHA", brandJa: "ミシャ", brandKo: "미샤", confidence: "verified" },
      { brand: "A'PIEU", aliases: ["APIEU"], brandJa: "アピュー", brandKo: "어퓨", confidence: "verified" },
      { brand: "MERZY", brandJa: "マージー", brandKo: "머지", confidence: "likely" },
    ],
  },
  {
    id: "vt",
    nameKo: "주식회사 브이티",
    nameEn: "VT Co.",
    ticker: "018290.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    revenueNote: "Diversified — also GMP laminating and a residual Cube Ent. stake; cosmetics is one segment",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "VT Cosmetics charts on both Japanese ladders — the market that made this ticker visible at all.",
    brands: [
      { brand: "VT Cosmetics", brandJa: "ブイティコスメテックス", brandKo: "브이티", aliases: ["VT", "Reedle Shot", "리들샷", "VTCOSMETICS"], consolidated: true, confidence: "likely" },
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
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "rom&nd charts on the Japanese makeup ladder and nowhere in the West. THIS RESTS ON A ONE-DAY PROBE, " +
      "not on banked history: the makeup node begins collecting today, so the judgement should be re-read " +
      "once a few weeks of that ladder exist.",
    brands: [{ brand: "rom&nd", brandJa: "ロムアンド", brandKo: "롬앤", aliases: ["romand"], confidence: "verified" }],
  },
  {
    id: "tonymoly",
    nameKo: "주식회사 토니모리",
    nameEn: "TONYMOLY",
    ticker: "214420.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "TONYMOLY", brandJa: "トニーモリー", brandKo: "토니모리", confidence: "likely" }],
  },
  {
    id: "hugel",
    nameKo: "휴젤 주식회사",
    nameEn: "Hugel",
    ticker: "145020.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "Wellage", brandKo: "웰라쥬", confidence: "verified", note: "In-house; not Humedix" }],
  },
  {
    id: "seoulligare",
    nameKo: "주식회사 서울리거",
    nameEn: "Seoulligare",
    ticker: "043710.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [
      { brand: "beplain", aliases: ["be plain"], brandJa: "ビープレーン", brandKo: "비플레인", stakePct: 86, consolidated: true, from: "2025-12-26", confidence: "verified", note: "via 모먼츠컴퍼니, ₩81.2bn" },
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
      "Centellian 24 held a top-30 Spanish and US slot on 24 of 30 observed days, and the company is " +
      "expanding offline in Japan and the US — so the Amazon ladder is a real read here, unlike most " +
      "pharma issuers.",
    source: "https://www.dkpharm.co.kr/m/esg/esg_result3.php",
    revenueNote:
      "KOSDAQ since 2007-05; never KOSPI. The cosmetics arm is now the largest division — 1Q26 Healthcare " +
      "₩99.8bn vs OTC ₩44.5bn + ETC ₩53.7bn — but cosmetics is ₩76.3bn of that Healthcare line, i.e. ~30% " +
      "of consolidated revenue, so a shelf move is roughly a 0.3x revenue move at the group line, NOT 1:1. " +
      "ITS HOLDCO IS PRIVATE: DK&Com Inc. (디케이앤컴, renamed from 동국헬스케어홀딩스 Jan 2026) holds 20.62% and is " +
      "unlisted, so unlike Amorepacific there is no holdco ticker to prefer — 086450 IS the expression. " +
      "NAME TRAPS: not 동국홀딩스 001230.KS (Dongkuk Steel), not 동국생명과학, not 동아제약. Also consolidates a " +
      "separate cosmetics ODM subsidiary, 리봄화장품 Ribom (~₩32.1bn FY2025), reported on its own line — " +
      "Centellian 24 is NOT in it, so a Ribom-made brand appearing on the ladder is a distinct ODM row, " +
      "never a second Centellian 24 row, or the roll-up double-counts this ticker.",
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
    confidence: "likely",
    channelMateriality: "unassessed",
    channelNote:
      "No Rejuran listing has charted on a banked ladder. Read this as unproven rather than absent: " +
      "until the brand key was corrected the matcher was looking for the two consecutive words " +
      "'Rejuran Cosmetic', which no product title carries, so the shelf could not have found it.",
    revenueNote:
      "A PDRN/PN medical-aesthetics company whose cosmetics line rides the same platform as its " +
      "injectables — so cosmetics is a fraction of the P&L, not the business.",
    reviewBy: "2026-12-31",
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
        confidence: "likely",
        note:
          "The cosmetics line only. The PDRN/PN injectable sold under the same name is a prescription " +
          "device that does not appear on a consumer beauty ladder, so a shelf hit here is cosmetics.",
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
    confidence: "likely",
    channelMateriality: "unassessed",
    channelNote: "None of its brands has charted on a banked ladder.",
    parent: {
      companyId: "its-hanbul",
      stakePct: 41.11,
      consolidated: true,
      from: "2017-05-01",
      confidence: "verified",
      note:
        "CONSOLIDATED ON DE FACTO CONTROL, not equity-methoded — the case this field exists to get right. " +
        "It's Hanbul's FY2025 사업보고서 lists 네오팜 under 연결대상 종속회사 with 지배력판단근거 " +
        "'사실상지배력' and states that although the holding is under 50% it can determine NeoPharm's " +
        "financial and operating policies. THE PERCENTAGE HAS A BASIS: 41.11% is voting shares excluding " +
        "treasury per that filing (~40.1% of issued shares; the 잇츠한불 외 3인 group is ~42.3%), and a " +
        "vendor profile will substitute whichever of the three it happens to carry. Control dates from " +
        "2017-05-01, not from the Dec 2015 agreement: 한불화장품 (unlisted) agreed then to buy 27.87% for " +
        "~₩72.1bn, NeoPharm's 최대주주 변경 was disclosed 2016-06-23 at 31.49%, and 잇츠스킨 absorbed its " +
        "own parent 한불화장품 on 2017-05-01 and renamed to 잇츠한불 — which is when THIS ticker became " +
        "the parent. A 2019 제3자배정 유상증자 lifted the stake to today's level.",
    },
    revenueNote:
      "Derma/barrier specialist, and a CONSOLIDATED subsidiary of It's Hanbul 226320.KS — not independent. " +
      "The brands below are NeoPharm's own, held directly rather than through brand sub-entities; that is " +
      "a statement about what sits UNDER NeoPharm, not about who sits above it. NeoPharm is also where the " +
      "group's profit sits, so 226320's consolidated line reads largely as a NeoPharm read — count the two " +
      "tickers once, not twice.",
    reviewBy: "2026-12-31",
    brands: [
      {
        brand: "Real Barrier",
        brandKo: "리얼베리어",
        // Two dictionary words in the order sunscreen and diaper-rash copy
        // uses verbatim ("creates a real barrier against UVA"). No separator
        // is involved, so no punctuation rule can reach it — only this can.
        neverMatch: ["Real Barrier"],
        confidence: "likely",
      },
      { brand: "Atopalm", brandKo: "아토팜", confidence: "likely" },
      { brand: "Zeroid", brandKo: "제로이드", confidence: "likely" },
    ],
  },
  {
    id: "its-hanbul",
    nameKo: "잇츠한불 주식회사",
    nameEn: "It's Hanbul",
    ticker: "226320.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    channelMateriality: "unassessed",
    channelNote: "It's Skin has not charted on a banked ladder.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "It's Skin", brandKo: "잇츠스킨", confidence: "likely" }],
  },
  {
    id: "outin-futures",
    nameKo: "주식회사 아우딘퓨쳐스",
    nameEn: "Outin Futures",
    ticker: "227610.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "uncertain",
    channelMateriality: "unassessed",
    channelNote: "Neogen Dermalogy has not charted on a banked ladder.",
    revenueNote: "Brand link established from secondaries only — not filing-read.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "Neogen Dermalogy", brandKo: "네오젠 더마로지", aliases: ["Neogen"], confidence: "uncertain" }],
  },
  {
    id: "aekyung",
    nameKo: "애경산업 주식회사",
    nameEn: "Aekyung Industrial",
    ticker: "018250.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    channelMateriality: "unassessed",
    channelNote:
      "AGE 20's has not charted on a banked ladder. LUNA cannot be counted either way — its name is "
      + "declared unmatchable (FOREO's device carries the same word), so the shelf is blind to it by "
      + "design rather than reporting an absence.",
    revenueNote:
      "KOSPI since 2018-03-22. Cosmetics (AGE20'S, LUNA) sits beside a large household/personal-care " +
      "business (2080, Kerasys), so cosmetics is only part of the P&L. CONTROL CHANGE — two dates, and " +
      "only the second one is the change: SPA signed 2025-10-21 for 16,672,578 shares (63.13%) with a 5% " +
      "deposit (₩23.5bn) paid that day, and control passing later to 뷰티라이프원(유) + 태광산업 at 31.56% " +
      "each on a revised ₩444.2bn consideration. The Oct 2025 date that circulates is the signing, not " +
      "the transfer; dating a change of control to a signature is how a date-keyed lookup ends up " +
      "attributing a quarter to the wrong owner.",
    reviewBy: "2026-12-31",
    brands: [
      { brand: "AGE 20's", brandKo: "에이지투웨니스", aliases: ["AGE20'S"], confidence: "likely" },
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
        confidence: "likely",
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
    channelNote: "Dr.Jart+ has not charted on a banked ladder.",
    source: "https://www.sec.gov/Archives/edgar/data/0001001250/000100125026000041/el-20260630.htm",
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
      "the bids were short, not because EL called it core, so the December review is a real one — " +
      "re-check if a held-for-sale classification appears in a 10-Q.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "Dr.Jart+", brandKo: "닥터자르트", aliases: ["Dr Jart", "DrJart"], confidence: "verified" }],
  },
  {
    id: "wonik",
    nameKo: "주식회사 원익",
    nameEn: "Wonik Corp",
    ticker: "032940.KQ",
    listed: true,
    tier: "brand_owner",
    confidence: "likely",
    channelMateriality: "unassessed",
    channelNote: "Cell Fusion C has not charted on a banked ladder; whether Amazon is a channel for it is not established.",
    source: "https://cellfusionc.co.kr/shopinfo/company.html",
    revenueNote:
      "KOSDAQ since 1997. Cosmetics reaches this ticker through subsidiary CMS Lab (씨엠에스랩), which owns the " +
      "Cell Fusion C brand — so the chain is brand → CMS Lab → Wonik, not brand → Wonik. STAKE IS " +
      "CONTESTED: 97.41% per a 2020 KOSDAQ technical-analysis report vs ~92% at end-2024 in secondaries; " +
      "left unrecorded rather than picked, pending a DART 사업보고서 read. This entry REPLACES a Cell Fusion C " +
      "row that sat under 'Parent not established' — the map was rendering a listed name as unresolved.",
    reviewBy: "2026-12-31",
    brands: [
      {
        brand: "Cell Fusion C",
        brandKo: "셀퓨전씨",
        confidence: "likely",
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
    confidence: "likely",
    channelMateriality: "not_applicable",
    channelNote: "The holdco of an ODM — two steps from the shelf. A customer's slot is not its revenue.",
    revenueNote: "The HOLDCO above Cosmax (192820.KS). Screen on the number; the opco did not rename with it.",
    reviewBy: "2026-12-31",
    brands: [],
  },
  {
    id: "kolmar-holdings",
    nameKo: "콜마홀딩스 주식회사",
    nameEn: "Kolmar Holdings",
    ticker: "024720.KS",
    listed: true,
    tier: "conglomerate",
    confidence: "likely",
    channelMateriality: "not_applicable",
    channelNote: "The holdco of an ODM — two steps from the shelf.",
    revenueNote:
      "The HOLDCO. Renamed from 한국콜마홀딩스 — screen on 024720, not the name; the OPCO 161890 is STILL " +
      "한국콜마 and did NOT rename with it. Holds 26.31% of Kolmar Korea directly, 26.55% with related " +
      "parties as at 2026-04-28; stale vendor profiles still carry ~30.23%. DOES NOT hold HK inno.N or " +
      "Yonwoo — both sit under the OPCO, so 024720 reaches them only through its 26% of 161890.",
    reviewBy: "2026-12-31",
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
    channelNote: "ODM — a customer's shelf move is not this company's revenue.",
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
    reviewBy: "2026-12-31",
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
      "ONLY: it owns no brand, and its customer mix is not disclosed brand by brand, so it carries no " +
      "read-through rows. First entry in the packaging tier, which was defined in the schema and empty.",
    reviewBy: "2026-12-31",
    brands: [],
  },
  {
    id: "cj-corp",
    nameKo: "씨제이 주식회사",
    nameEn: "CJ Corp",
    ticker: "001040.KS",
    listed: true,
    tier: "conglomerate",
    confidence: "likely",
    channelMateriality: "not_applicable",
    channelNote:
      "A diversified group whose beauty exposure is one unlisted retail subsidiary; an Amazon slot says " +
      "nothing measurable about this ticker.",
    revenueNote:
      "Holds ~51% of the unlisted CJ Olive Young, Korea's dominant beauty retailer — the channel most " +
      "of the private brands on this board actually sell through. Food, logistics and entertainment " +
      "dominate the P&L, so treat this as the only listed door to Olive Young, not as a beauty name.",
    reviewBy: "2026-12-31",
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
      "TWO DIFFERENT RELATIONS, and only one is brand-scoped. Its Mizon DISTRIBUTION rights cover six " +
      "APAC markets — Indonesia, Malaysia, Singapore, Vietnam, Thailand, Australia — none of which this " +
      "board reads, so Mizon's Spanish slots are not distribution revenue for 054220. Its 18.90% EQUITY " +
      "stake is in PFD the company and therefore does move with all three PFD brands, Spain included, " +
      "though only through equity-method net income rather than revenue.",
    source: "https://kind.krx.co.kr",
    revenueNote:
      "Primarily a power-systems and IT company; cosmetics is a diversification, not the business. Acquired " +
      "18.90% of PFD (completed 2024-12-11, disclosed 2024-12-12) — a MINORITY, NON-CONSOLIDATING stake, so " +
      "PFD's revenue does not enter 054220's top line and only its share of net income appears below the " +
      "operating line.",
    reviewBy: "2026-12-31",
    brands: [],
  },

  // ═══ UNLISTED BRAND OWNERS ═══════════════════════════════════════════════
  {
    id: "loccitane",
    nameKo: "록시땅 그룹",
    nameEn: "L'Occitane Group",
    listed: false,
    ipoStatus: "delisted — taken private 2024-10",
    ipoState: "blocked",
    tier: "brand_owner",
    confidence: "verified",
    channelMateriality: "minor",
    channelNote:
      "Erborian charts steadily in Spain and France — 12 distinct listings in the banked cache — so the " +
      "channel is real, but it is one Korean-founded line inside a multi-brand French group whose other " +
      "names dwarf it, and materiality is a question about the CHANNEL, not about tradability. " +
      "Separately, and for a different reason, there is nothing to trade: the group went private off HKEX " +
      "in October 2024.",
    source: "https://group.loccitane.com/group/who-we-are",
    revenueNote:
      "KOREAN-FOUNDED, FOREIGN-OWNED — the reason Erborian kept surfacing in the unmapped queue. L'Occitane " +
      "bought 50.14% of Erborian's operating entity Symbiose Cosmetics France S.A.S. in Jul 2012, rising to " +
      "~63% after a reserved capital increase; founders Katalin Berenyi and Hojung Lee retained the rest and " +
      "no later buyout is established. EFFECTIVE DATING: the group traded as 0973.HK until Reinold Geiger's " +
      "HK$34/share take-private, completed 2024-10-15 with shares withdrawn 2024-10-16 (Blackstone and " +
      "Goldman Sachs Alternatives financing). So Erborian's expression was 'diluted' via 0973.HK up to that " +
      "date and 'none_private' after it.",
    reviewBy: "2026-12-31",
    brands: [
      {
        brand: "Erborian",
        confidence: "verified",
        from: "2012-07-01",
        note: "Korean-inspired French house; charting 27 of 30 observed days in ES/FR at best rank #13.",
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
    channelNote: "Mizon charted 14 of 30 observed days in Spain at best rank #14 — a large share of a small company.",
    source: "https://mizon.pfdbrand.com/about-us",
    revenueNote:
      "Small: whole-company revenue ₩27.3bn with ₩2.99bn OP. UNIT TRAP — several English summaries render " +
      "the Korean '273억원' as '273 billion won', a 100x error, the same shape this map already flags on " +
      "Craver. PFD was founded 2015 and holds the Mizon trademark; the brand itself dates to 2007, so PFD " +
      "is not its originator and the acquisition date is not established.",
    reviewBy: "2026-12-31",
    brands: [
      { brand: "Mizon", brandKo: "미즈온", confidence: "verified" },
      { brand: "VILLAGE 11 FACTORY", confidence: "likely" },
      { brand: "STEBLANC", confidence: "likely" },
    ],
    readThrough: [
      {
        companyId: "vitzrosys",
        relation: "equity_stake",
        stakePct: 18.9,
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
          "A MINORITY, NON-CONSOLIDATING stake: PFD is not Vitzrosys's subsidiary and PFD revenue does not " +
          "enter 054220's top line. Vitzrosys separately distributes Mizon in six APAC markets (Indonesia, " +
          "Malaysia, Singapore, Vietnam, Thailand, Australia) — none of which this board reads.",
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
    channelNote: "Charted 15 of 30 observed days across four marketplaces — broad for a single-brand company.",
    source: "https://arencia.com/",
    revenueNote:
      "Single-brand Korean company, founded 2017-03-28, rep. Lim Joo-hyun, biz reg 797-81-00501, Gangnam-gu " +
      "Seoul. Runs its own plant ('Fresh House'), so there is no ODM read-through to a listed manufacturer " +
      "either. Shareholding structure is UNRESOLVED rather than confirmed-independent — no funding round, " +
      "listed holder or acquisition found, which is not the same as knowing there are none.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "Arencia", brandKo: "아렌시아", confidence: "verified" }],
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
    channelMateriality: "minor",
    channelNote: "EQQUALBERRY appeared on the US facial-skin-care ladder in Sept 2026; too new to read as more than a debut.",
    source: "https://eqqualberry.com/",
    revenueNote:
      "Korean brand aggregator founded Jul 2019, CEO Choi Yun-ho, biz reg 182-88-01269. ₩12bn Series A " +
      "closed Jan 2022 — all financial investors, no listed strategic, so there is NO equity read-through " +
      "to map. NAME COLLISION: do not confuse with 부스터즈 Boosterz, a consolidated subsidiary of FSN " +
      "(214270.KQ) — a different company one Korean character away, also in brand commerce.",
    reviewBy: "2026-12-31",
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
    channelNote: "JIYU debuted on the US facial-skin-care ladder in Sept 2026; Amazon is its primary channel.",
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
    channelNote:
      "Korea's dominant beauty retailer and the channel most private brands on this board sell " +
      "through — which is exactly why an Amazon ladder cannot see it. Here so the board can say that " +
      "out loud rather than leaving the retail tier empty.",
    source: "https://corp.oliveyoung.com/ko/business/brand",
    revenueNote:
      "Unlisted; ~51% held by CJ Corp (001040.KS), which is the only listed door to it. Its private " +
      "labels are house brands of the retailer, not third-party brands it merely stocks.",
    reviewBy: "2026-12-31",
    parent: {
      companyId: "cj-corp",
      stakePct: 51.2,
      consolidated: true,
      confidence: "likely",
      note: "CJ Corp consolidates Olive Young, so 100% of its revenue reaches the group top line.",
    },
    brands: [
      { brand: "BIOHEAL BOH", brandKo: "바이오힐보", confidence: "verified" },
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
    channelNote: "NOONI charted in the US during QA; Amazon and US mass retail are its route to market.",
    source: "https://tnnews.co.kr/archives/292976",
    revenueNote:
      "Korean brand builder, CEO 하형석; NOONI is an in-house brand with no separate entity or disclosed " +
      "stake. This entry REPLACES a NOONI row under 'Parent not established'. No IPO status is recorded: a " +
      "reported Samsung Securities mandate could not be confirmed from any reachable source, and an " +
      "unverified 'preparing' here would flip the board's chip to IPO PENDING.",
    reviewBy: "2026-12-31",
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
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "likely",
    channelMateriality: "unassessed",
    channelNote: "Has not charted on a banked ladder; its shelf presence is unestablished.",
    source: "https://houseofhur.co.kr",
    revenueNote:
      "A JOINT VENTURE, not a Goodai subsidiary — which is why the brand does NOT sit in goodai-global's " +
      "brand list. Goodai Global acquired the House of Hur cosmetics business in Jan 2022 and operates it " +
      "through this entity, in which Goodai and the founder side both hold equity; the split is " +
      "undisclosed, so no stake is recorded. THE FOUNDER IS KOREAN: Sunnydahye / 써니다혜 (허다혜) is a " +
      "Korean creator raised in Indonesia from age four, and the brand carries her own surname 허/Hur. " +
      "The 'Indonesian influencer' shorthand in Korean press describes her market, not her nationality — " +
      "worth getting right, because the JV rationale Goodai gave was buying into her existing Indonesian " +
      "infrastructure (기존 인도네시아 인프라), which only makes sense once the two are kept apart. She " +
      "stayed on as creative director. This entry REPLACES a House of Hur row under 'Parent not " +
      "established'.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "House of Hur", brandJa: "ハウスオブハー", confidence: "likely", from: "2022-01-01" }],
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
    channelNote: "Mediheal has not charted on a banked ladder; its Amazon presence is unestablished.",
    source: "https://www.insightkorea.co.kr/news/articleView.html?idxno=202406",
    revenueNote:
      "Unlisted 'beauty unicorn'; Mediheal is its flagship. FY2023 revenue ₩281.7bn, OP ₩13.8bn (OP down " +
      "42% YoY) — two fiscal years stale, so treat as scale context only, not a current figure. " +
      "IMPORTANT FOR THIS MAP: L&P was formerly the controlling shareholder of Manyo Factory (439090.KQ) " +
      "and sold out in 2025, so it is NOT a read-through to that ticker today.",
    reviewBy: "2026-12-31",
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
    channelNote: "Charted 11 of 30 observed days in Germany; a direct-to-Amazon brand.",
    source: "https://www.getrael.com/",
    revenueNote:
      "US-DOMICILED, NOT A KOREAN ISSUER — mapped so the queue stops re-surfacing it, and flagged so nobody " +
      "reads its slots as Korean corporate exposure. Founded 2017 in Los Angeles by three Korean-American " +
      "women (Yanghee Paik, Aness An, Binna Won), with a Seoul product/R&D office and Korean contract " +
      "manufacturing. CONTROL CHANGED 2026-08-24: TowerBrook Capital Partners took a majority at a reported " +
      "~₩400bn, buying out the venture and strategic holders; Yanghee Paik remains CEO. Still no listed " +
      "parent and no Korean issuer.",
    reviewBy: "2026-12-31",
    brands: [{ brand: "Rael", brandKo: "라엘", confidence: "verified", from: "2017-01-01" }],
  },
  {
    id: "goodai-global",
    nameKo: "주식회사 구다이글로벌",
    nameEn: "GOODAI GLOBAL INC.",
    listed: false,
    ipoStatus: "IPO preparing — preliminary review not yet filed",
    ipoState: "pending",
    tier: "brand_owner",
    tier1: true,
    confidence: "verified",
    source: "https://goodai-global.com/en/company/intro",
    revenueNote:
      "English legal name is GOODAI — 'Gudai' fails entity matching. KOSPI filing expected ~Q3 2026, " +
      "listing early 2027 (slipped ~6 months on Craver's competing Japan listing plan). FY2025 " +
      "consolidated revenue ₩1.4717tn vs ₩373bn — overwhelmingly M&A consolidation, NOT organic.",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "Beauty of Joseon charts in the UK and Germany; TIRTIR on the Japanese makeup ladder.",
    brands: [
      { brand: "Beauty of Joseon", brandJa: "ビューティーオブジョソン", brandKo: "조선미녀", aliases: ["beautyofjoseon"], confidence: "verified" },
      {
        brand: "TIRTIR", brandJa: "ティルティル", brandKo: "티르티르", stakePct: 75, consolidated: true, from: "2025-03-01",
        confidence: "uncertain",
        note:
          "TWO transactions: Apr 2024 bought 49.98% held as a JOINTLY-CONTROLLED entity (equity method) " +
          "— ZERO TIRTIR revenue in Goodai FY2024. Mar 2025 remaining stake → consolidation begins here. " +
          "Final stake genuinely conflicts across sources (75% vs 100%).",
      },
      { brand: "Round Lab", brandJa: "ラウンドラボ", brandKo: "라운드랩", confidence: "verified", note: "via 서린컴퍼니 Seorin 100%; Dokdo Toner" },
      {
        brand: "Skinfood", brandKo: "스킨푸드", stakePct: 99.95, consolidated: true, confidence: "likely",
        // NO brandJa ON PURPOSE. Japan writes this brand スキンフード, which is
        // also the ordinary katakana for "skin food" AND the Japanese product
        // name of Weleda's Skin Food — a long-running non-Korean staple of that
        // shelf. Registering it credited Weleda's slots to Skinfood and
        // therefore to Goodai Global, verified against this repo's own matcher.
        // English writes the phrase as two tokens so the Latin alias never had
        // the exposure; Japanese writes it as one run, and a word boundary is
        // no defence against a generic compound. Its Japanese listings go
        // unattributed unless they also carry the Latin or Hangul form, which
        // is the trade `attribution.ts` exists to make.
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
    ipoStatus: "own Japan listing plan reported 2026-04",
    ipoState: "exploring",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "Chain: Goodai → 티엠뷰티 TM Beauty (SPC) → 일본 크레이버홀딩스 Craver Holdings (Japan) → Craver → " +
      "SKIN1004. 85% closed 2024-12-28 for ₩245.6bn (NOT '2.456tn' — a 10x mistranslation circulates). " +
      "The chain-level Craver stake rose 85.37% → ~97% during 2025. But Goodai holds only 53.21% of TM " +
      "Beauty and TM Beauty only 88.71% of the Japanese holdco, so its LOOK-THROUGH interest is ~45.9%, " +
      "not 85% and not the ~51.8% this file carried before the middle level was found. Craver " +
      "consolidates into Goodai, so 100% of revenue flows up (Craver alone is ~46% of Goodai " +
      "consolidated) while MORE than half the profit is minority interest. 주식회사 스킨천사 was " +
      "absorb-merged into Craver 2025-03-31 and no longer exists.",
    parent: {
      companyId: "goodai-global",
      // NO `stakePct`, deliberately. The field means a DIRECT holding in the
      // child, and Goodai holds none of Craver directly — the shares sit in
      // the TM Beauty chain. Stamping 97.29% here also asserted that level on
      // 2024-12-28, when the file's own revenueNote says the closing was
      // 85.37%. What the link asserts is control from that date, which is
      // true; the levels live in the note, where they can be dated in prose.
      consolidated: true,
      lookThroughPct: 45.9,
      from: "2024-12-28",
      confidence: "likely",
      note:
        "FOUR levels, not three — and the third is in JAPAN, inserted in late 2025. Goodai holds 53.21% " +
        "of TM Beauty (end-2025, up from 24.21% end-2024; 53.51% per two other press reads — FIs hold " +
        "the rest: 미래에쿼티 ~22%, 에이준프라임 ~13%, 제이제이원 ~10%). TM Beauty holds 88.71% of " +
        "크레이버홀딩스 Craver Holdings (Japan) — 法人番号 8010003047393, founded as a 合同会社 on " +
        "2025-05-22 and converted to a 株式会社 on 2025-12-23 so that it can list — into which TM Beauty " +
        "contributed its Craver shares in-kind in Nov 2025. Craver Holdings then holds ~97% of Craver " +
        "(97.29% on the chain most outlets print; thebell reads 94.82% at end-2025, the balance possibly " +
        "still held directly by TM Beauty). 0.5321 × 0.8871 × 0.9729 = 45.9%, and every reading of the " +
        "disputed levels lands in 44.8–46.2%. THE OLD ~51.8% WAS CORRECT ARITHMETIC ON A CHAIN MISSING A " +
        "LEVEL (0.5321 × 0.9729 = 51.77%) — which is the shape of this mistake, not a rounding. Craver " +
        "still CONSOLIDATES into Goodai: control is unbroken down all four levels and 100% of revenue " +
        "flows up, while MORE THAN HALF the profit is minority interest. Goodai tried to buy the Craver " +
        "FIs out at ~₩1.2tn to collapse the chain; talks died on price in Aug 2026, so Goodai (KOSPI) and " +
        "Craver (TSE, via Craver Holdings) are on separate listing tracks and the four levels stand.",
    },
    channelMateriality: "material",
    channelNote: "SKIN1004 charts on the Japanese facial-skin-care ladder; Amazon is a real channel for it.",
    reviewBy: "2026-10-31",
    brands: [
      { brand: "SKIN1004", aliases: ["skin1004"], confidence: "verified" },
      { brand: "ZOMBIE BEAUTY", confidence: "likely" },
      { brand: "COMMONLABS", confidence: "likely" },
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
    ipoStatus: "no known plan — explicitly declined Aug 2025",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "~100% held by co-CEOs 이선형/이창주. FY2025 revenue ₩717.7bn, OP ₩129.5bn (+68%), ~90% overseas. " +
      "TRAP: in Aug 2025 The Founders BOUGHT ~1% of HK-listed YesAsia — that is Anua's owner investing " +
      "OUT, not Anua becoming listed. The '₩1tn milestone' press is run-rate/GMV, not reported revenue.",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "Anua leads the Japanese ladders and holds the US; Amazon is a primary channel.",
    brands: [
      { brand: "Anua", brandJa: "アヌア", brandKo: "아누아", confidence: "verified" },
      { brand: "FROM LABS", confidence: "likely" },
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
    ipoStatus: "IPO preparing — Samsung Securities lead, filing targeted 2H2026",
    ipoState: "pending",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote: "FY2025 revenue ₩325bn+; ~₩1tn valuation talk",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [
      { brand: "numbuzin", brandJa: "ナンバーズイン", brandKo: "넘버즈인", confidence: "verified" },
      { brand: "fwee", brandKo: "퓌", confidence: "likely" },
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
    confidence: "likely",
    revenueNote: "FY2024 revenue ₩135.7bn (+226.5%)",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "Biodance's Bio-Collagen mask charted in five of five markets on every observed day.",
    brands: [{ brand: "Biodance", brandJa: "バイオダンス", brandKo: "바이오던스", aliases: ["BIODANCE"], confidence: "likely" }],
    readThrough: [
      {
        companyId: "genic", relation: "odm", confidence: "likely", disclosed: true,
        brands: ["Biodance"], skus: ["Bio-Collagen Real Deep Mask"],
        note: "Disclosed, NOT sole — a hydrogel mask of this scale is routinely multi-sourced.",
      },
    ],
  },
  {
    id: "torriden",
    nameKo: "주식회사 토리든",
    nameEn: "Torriden",
    listed: false,
    ipoStatus: "no plan — LG H&H sale talks COLLAPSED Jan 2026; open to sale, ~₩1tn talk",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote: "FY2025 revenue ₩274.3bn, OP ₩60.4bn. Founders 45%/25%, no financial investor.",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "TORRIDEN", brandJa: "トリデン", brandKo: "토리든", aliases: ["Dive-In"], confidence: "verified" }],
  },
  {
    id: "parket",
    nameKo: "주식회사 파켓",
    nameEn: "Parket",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote: "Echo Marketing holds ~23.4–24% on an EQUITY-METHOD basis — not consolidated",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "mixsoon", brandJa: "ミクスン", brandKo: "믹순", confidence: "verified" }],
  },
  {
    id: "ferenbell",
    nameKo: "주식회사 페렌벨",
    nameEn: "FERENBELL",
    listed: false,
    ipoStatus: "100% JKL Partners; sale process running ~1yr, no preferred bidder as of Jul 2026",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "SOME BY MI", aliases: ["SOMEBYMI"], brandJa: "サムバイミー", brandKo: "썸바이미", confidence: "verified" }],
  },
  {
    id: "isntree",
    nameKo: "주식회사 이즈앤트리",
    nameEn: "ISNTREE",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "Isntree", aliases: ["ISNTREE"], brandJa: "イズエンツリー", brandKo: "이즈앤트리", confidence: "verified", note: "Korean is 이즈앤트리, not 이즌트리" }],
  },
  {
    id: "leegeeham",
    nameKo: "이지함화장품",
    nameEn: "Leegeehaam (LJH)",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "Dr.Ceuracle", aliases: ["drceuracle"], brandJa: "ドクターシュラクル", brandKo: "닥터슈라클", confidence: "verified" }],
  },
  {
    id: "dfs-company",
    nameKo: "디에프에스컴퍼니",
    nameEn: "DFS Company",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "Haruharu Wonder", brandJa: "ハルハルワンダー", brandKo: "하루하루원더", aliases: ["Haruharu", "haruharu wonder"], confidence: "verified" }],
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
    reviewBy: "2026-12-31",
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
    channelNote: "Purito charted 22 observed days in Germany; Amazon is a real channel for it.",
    source: "https://dealsite.co.kr/articles/139656",
    revenueNote:
      "CEO 조인제. 100% held by PE firm Coston Asia through the SPC 코스톤네이처홀딩스 (Coston Nature Holdings) " +
      "since 2022, acquired for ₩37.3bn out of Coston's second blind fund. The OPCO is what carries the " +
      "brand and earns the Amazon slots; the SPC and the fund are ownership metadata above it, not the " +
      "entity to attribute to. Upgraded from 'uncertain' — the earlier link was address-match " +
      "corroboration only, and is now deal-sourced.",
    reviewBy: "2026-12-31",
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
      "so the row dates the deal by the release. No closing was found as of 2026-09-28, so do not write " +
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
    channelNote: "I'm From has not charted on a banked ladder; its Amazon presence is unestablished.",
    source: "https://imfrom.co.kr/shopinfo/company.html",
    revenueNote:
      "Established 2009. The I'm From mall's own seller-of-record footer gives 랩앤컴퍼니(주) with BRN " +
      "105-87-32598 at the company's Gangnam address — a disclosure mandated by 전자상거래법, which settles " +
      "the link that was previously single-sourced. '아임프롬' is a trading name on the same BRN, NOT a " +
      "separate entity.",
    reviewBy: "2026-12-31",
    brands: [
      { brand: "I'm From", aliases: ["Im From"], brandJa: "アイムフロム", brandKo: "아임프롬", confidence: "verified" },
      { brand: "SKIN&LAB", brandKo: "스킨앤랩", confidence: "likely" },
      { brand: "CHICA Y CHICO", brandKo: "치카이치코", confidence: "likely" },
    ],
  },
  {
    id: "gp-club",
    nameKo: "지피클럽",
    nameEn: "GP Club",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "likely",
    revenueNote: "Also owns 36.78% of listed KODI (080530) — an ownership link, not a manufacturing one",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "JM Solution", aliases: ["JMsolution"], brandJa: "ジェイエムソリューション", brandKo: "제이엠솔루션", confidence: "likely" }],
  },

  // ═══ ODM / OEM — where private-brand momentum becomes tradable ════════════
  {
    id: "cosmax",
    nameKo: "주식회사 코스맥스",
    nameEn: "Cosmax",
    ticker: "192820.KS",
    listed: true,
    tier: "odm_oem",
    confidence: "verified",
    revenueNote:
      "Global #1 cosmetics ODM and the ONLY listed ODM that publishes its customer list. Q4'25 IR deck " +
      "names 아누아 Anua, 메디큐브 medicube, 비나우 Benow(numbuzin), 정샘물, 쏘내추럴. ODM links are " +
      "non-exclusive and capture manufacturing margin only.",
    reviewBy: "2026-10-31",
    channelMateriality: "not_applicable",
    channelNote:
      "An ODM earns manufacturing margin on its customers' SKUs. Its customers' slots are a demand read on the customer, never revenue for this ticker.",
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
      "The OPCO. Company-announced joint 100m-unit milestone with Goodai on Beauty of Joseon Relief Sun. " +
      "Owns Yonwoo 100% (packaging; ex-KOSDAQ 115960, DELISTED Feb 2024 — no live ticker) and 43.0% of " +
      "HK inno.N. Kolmar Holdings (024720) reaches these only through its 26.31% of 161890.",
    reviewBy: "2026-10-31",
    channelMateriality: "not_applicable",
    channelNote:
      "Same as every ODM: a customer's shelf move is not this company's revenue.",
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
    revenueNote:
      "FY2025 revenue ₩640.9bn (+22.2%), OP ₩83.5bn — 13.0% OPM, best of the listed ODMs; Korea entity " +
      "Q4'25 +53.8% YoY. Owns Englewood Lab 66.67%. Customer links (Beauty of Joseon, SKIN1004) are " +
      "PRESS-ASSERTED only — its IR customer logos are unextractable images.",
    reviewBy: "2026-10-31",
    channelMateriality: "not_applicable",
    channelNote:
      "ODM — a customer's shelf move is not this company's revenue.",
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
    revenueNote:
      "Holds a DISCLOSED ODM manufacturing-and-supply contract for Biodance's Bio-Collagen mask, with " +
      "capacity expanded twice. But do NOT present it as sole supplier — 엔코스 Encos and 아이큐어 iCure " +
      "are also named in other sources, and multi-sourcing is plausible for an Amazon top-10 SKU.",
    reviewBy: "2026-10-31",
    channelMateriality: "not_applicable",
    channelNote:
      "ODM — Biodance's slots are Genic's customer's demand, not Genic's revenue.",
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
    revenueNote:
      "Colour-cosmetics ODM. Beauty Synergy (Ascent EP) is the 41.22% largest shareholder since 2025. " +
      "Customer links (rom&nd, 3CE, CLIO, AMUSE) are press-only.",
    reviewBy: "2026-10-31",
    channelMateriality: "not_applicable",
    channelNote:
      "ODM — a customer's shelf move is not this company's revenue.",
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
    revenueNote:
      "Operates StyleKorean. NOT an Amazon read-through — it EXITED Amazon's low-margin fulfilment " +
      "business and Amazon contribution is ~zero. Also not primarily a US story: Q3'25 mix was Europe " +
      "34.0% > North America 24.3% > Asia 17.7%. Its US book is customer-concentrated (iHerb >half). " +
      "Live risk: Goodai — its largest customer at 23.6% of Q3'25 revenue — bought Hansung USA (Feb 2026).",
    reviewBy: "2026-10-31",
    channelMateriality: "not_applicable",
    channelNote:
      "It EXITED Amazon's low-margin fulfilment business and its Amazon contribution is ~zero. Its top-10 book is a different lens, never an Amazon read-through.",
    brands: [],
  },

  // ═══ SILICON2 TOP-10 BRANDS — private owners, verified 2026-07-25 ════════
  // Silicon2 publishes a "brand equity investment" table (1Q2026 IR Book p.13)
  // listing minority stakes in several of the brands it distributes. Those are
  // EQUITY-METHOD ASSOCIATES, not subsidiaries: only a share of net income
  // reaches Silicon2, below the operating line. The distribution relationship
  // (which flows through Silicon2's revenue) is usually the larger linkage.
  {
    id: "pyunkang",
    nameKo: "주식회사 편강한방피부과학연구소",
    nameEn: "Pyunkang Oriental Medical Skin Science Research Institute",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "FY2025 revenue ₩36.56bn (~flat YoY after ~+60% in FY2024), net income ₩2.68bn. Q1 2026 net " +
      "income collapsed to ₩61.7m on ₩7.87bn revenue — sharp margin compression. Silicon2's purchases " +
      "from it fell ~30% YoY to ₩9.57bn. LINEAGE TRAP: 편강한의원 (the clinic, director 서효석) is a " +
      "SEPARATE organisation and is NOT the brand owner, despite the heritage marketing. There is also " +
      "no legal entity called '(주)편강율' — 편강율 is a brand, not a company.",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "Pyunkang Yul", brandJa: "ピョンガンユル", brandKo: "편강율", confidence: "verified" }],
    readThrough: [
      {
        companyId: "silicon2", relation: "equity_stake", stakePct: 10.0, consolidated: false,
        brands: ["Pyunkang Yul"], from: "2017-12-20",
        confidence: "verified", disclosed: true,
        note: "Held since 2017-12-20, flat at 10.00% through Q1 2026. Cost ₩300m, carrying value ₩1.36bn — immaterial to Silicon2.",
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
    revenueNote: "All Clean Balm is the hero SKU. Silicon2 is the only listed shareholder on its audited roster.",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "heimish", brandJa: "ヘイミッシュ", brandKo: "헤이미쉬", confidence: "verified" }],
    readThrough: [
      {
        companyId: "silicon2", relation: "equity_stake", stakePct: 24.1, consolidated: false,
        brands: ["heimish"], from: "2016-03-01",
        confidence: "verified", disclosed: true, note: "Held since 2016-03.",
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
    revenueNote: "Korean name is 벤튼 (not 벤톤).",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "BENTON", brandJa: "ベントン", brandKo: "벤튼", confidence: "verified" }],
    readThrough: [
      {
        companyId: "silicon2", relation: "equity_stake", stakePct: 25.0, consolidated: false,
        brands: ["BENTON"], from: "2016-11-01",
        confidence: "verified", disclosed: true, note: "Held since 2016-11 — Silicon2's largest brand stake.",
      },
    ],
  },
  {
    id: "picton",
    nameKo: "주식회사 픽톤",
    nameEn: "PICTON CO., LTD.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "Founded May 2021. Silicon2 CUT its stake from 32.52% to 14.70% by board resolution 2025-10-17 " +
      "(타법인출자 지분 매각) — a reduction, not an increase, in a brand that was climbing at the time.",
    reviewBy: "2026-10-31",
    channelMateriality: "unassessed",
    brands: [{ brand: "TOCOBO", brandJa: "トコボ", brandKo: "토코보", confidence: "verified" }],
    readThrough: [
      {
        // THE PRIOR ERA, kept as its own row. `from` on the row below is a
        // stake-CHANGE date, unlike the three sibling Silicon2 rows where it is
        // a relationship-START date — and once `readThroughCovers` began
        // filtering by date, that difference stopped being cosmetic: every
        // as-of date before the cut resolved to NO relation at all, when the
        // truth is a larger one. No `from` here because the acquisition date is
        // not established, which is exactly what an omitted `from` means.
        companyId: "silicon2", relation: "equity_stake", stakePct: 32.52, consolidated: false,
        brands: ["TOCOBO"], to: "2025-10-17",
        confidence: "verified", disclosed: true,
        note:
          "The stake as it stood until the 2025-10-17 board resolution. Banked history before that date " +
          "must read 32.52%, not 14.70% and not nothing.",
      },
      {
        companyId: "silicon2", relation: "equity_stake", stakePct: 14.7, consolidated: false,
        brands: ["TOCOBO"], from: "2025-10-17",
        confidence: "verified", disclosed: true,
        note:
          "198,000 shares. The stake was 32.52% until the board resolution of 2025-10-17 cut it to " +
          "14.70% — Silicon2 sold down into the brand's rise. The `from` date matters: banked history " +
          "before it must keep reading the larger stake.",
      },
    ],
  },
  {
    id: "getbeauty",
    nameKo: "주식회사 겟뷰티",
    nameEn: "GETBEAUTY Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote: "No listed stakeholder established. Romanization is not standardised in filings.",
    reviewBy: "2026-10-31",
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
    revenueNote:
      "No listed stakeholder established — notably NOT in Silicon2's brand-equity table despite the " +
      "brand's sharp 2025→1Q2026 rise to #3.",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "Dr.Althea charted in four markets, though never durably.",
    brands: [
      {
        brand: "Dr.Althea", brandJa: "ドクターエルシア", brandKo: "닥터엘시아", aliases: ["Dr Althea"], confidence: "verified",
        note: "Official Korean is 닥터엘시아 — '닥터알테아' is a naive transliteration that will miss on matching.",
      },
    ],
  },
  {
    id: "absolv-lab",
    nameKo: "주식회사 앱솔브랩",
    nameEn: "Absolv Lab Co., Ltd.",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    revenueNote:
      "BRN 711-87-00381. Four romanizations in the wild (Absolv/Absorb/Absolve/AppSolve Lab) — one " +
      "company. Explicitly NOT in Silicon2's brand-equity table.",
    reviewBy: "2026-10-31",
    channelMateriality: "material",
    channelNote:
      "celimax charted every observed day in four markets.",
    brands: [{ brand: "celimax", brandJa: "セリマックス", brandKo: "셀리맥스", confidence: "verified" }],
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
      { brand: "LAKA", brandKo: "라카", confidence: "unresolved", note: "Sold out of Goodai, completed Aug 2025; new owner not established" },
      {
        brand: "Dr.Melaxin", brandKo: "닥터멜락신", confidence: "unresolved",
        note: "Found charting live at US #77 (Collagen Multi Balm Stick) during QA — parent not yet established",
      },
      {
        brand: "MEDITHERAPY", brandKo: "메디테라피", confidence: "unresolved",
        note:
          "Charts in the US top 100 (Retinal Skin Booster). Note: its name contains the substring " +
          "'thera', which is exactly what produced a false 'Hera' match before word-boundary " +
          "attribution — it is a REAL and distinct brand, not a parsing artefact.",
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
