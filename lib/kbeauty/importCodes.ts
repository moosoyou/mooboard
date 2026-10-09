/**
 * The codes the import-share view reads, and what each one is. Pure and
 * dependency-free, so the source parsers, the fold, the backfill and the tests
 * all read ONE declaration.
 *
 * TWO IMPORTERS, EACH IN ITS OWN CODES. Nothing is translated between them:
 * a share is computed inside one importer's statistics, so Japan's origins stay
 * Japan Customs' three-digit country codes and the EU's stay Eurostat's
 * GEONOM partner codes, as banked. Names are attached only for display.
 *
 *  · Japan (MOF trade statistics via e-Stat): every row of the
 *    "Commodity by Country" table is an ORIGIN — "all origins" is the sum of
 *    every row. The three Special Area codes (701 For Order, 702 Unknown,
 *    703 bonded manufacturing) count in that total but are not countries, so
 *    they are never ranked and never named as an "other" origin.
 *  · EU-27 (Eurostat Comext DS-045409, reporter EU27_2020): the denominator is
 *    the published extra-EU aggregate, EXT_EU27_2020. Verified on the
 *    2026-10-07 answer (every month Jan 2021–Jul 2026, to the euro): it equals
 *    the non-member partner codes plus the special codes QP, QW and QZ.
 *    QV (not specified, intra-EU) sums with the 27 members to INT_EU27_2020, so
 *    it is intra-EU trade like them and is neither banked nor counted. QA is
 *    Qatar, a country, not a special code.
 */

/* ── Japan ──────────────────────────────────────────────────────────── */

/**
 * Japan Customs' country codes, in full, with the names Japan Customs gives
 * them — https://www.customs.go.jp/toukei/sankou/code/country_e.htm, read
 * 2026-10-07 (235 codes). The e-Stat file's Country column carries the code.
 */
export const MOF_COUNTRIES: Readonly<Record<string, string>> = {
  // Asia
  "103": "Republic of Korea", "104": "North Korea", "105": "People's Republic of China", "106": "Taiwan", "107": "Mongolia", "108": "Hong Kong",
  "110": "Viet Nam", "111": "Thailand", "112": "Singapore", "113": "Malaysia", "116": "Brunei", "117": "Philippines", "118": "Indonesia",
  "120": "Cambodia", "121": "Laos", "122": "Myanmar", "123": "India", "124": "Pakistan", "125": "Sri Lanka", "126": "Maldives", "127": "Bangladesh",
  "128": "Timor-Leste", "129": "Macao", "130": "Afghanistan", "131": "Nepal", "132": "Bhutan",
  // Middle East
  "133": "Iran", "134": "Iraq", "135": "Bahrain", "137": "Saudi Arabia", "138": "Kuwait", "140": "Qatar", "141": "Oman", "143": "Israel",
  "144": "Jordan", "145": "Syria", "146": "Lebanon", "147": "United Arab Emirates", "149": "Yemen", "158": "The West Bank and Gaza Strip",
  // Central and East Europe,Russia etc.
  "150": "Azerbaijan", "151": "Armenia", "152": "Uzbekistan", "153": "Kazakhstan", "154": "Kyrgyz", "155": "Tajikistan", "156": "Turkmenistan",
  "157": "Georgia", "223": "Poland", "224": "Russia", "227": "Hungary", "229": "Albania", "231": "Romania", "232": "Bulgaria", "235": "Estonia",
  "236": "Latvia", "237": "Lithuania", "238": "Ukraine", "239": "Belarus", "240": "Moldova", "245": "Czech Republic", "246": "Slovakia",
  // Western Europe
  "201": "Iceland", "202": "Norway", "203": "Sweden", "204": "Denmark", "205": "United Kingdom", "206": "Ireland", "207": "Netherlands",
  "208": "Belgium", "209": "Luxembourg", "210": "France", "211": "Monaco", "212": "Andorra", "213": "Germany", "215": "Switzerland",
  "216": "Azores (Portugal)", "217": "Portugal", "218": "Spain", "219": "Gibraltar (UK)", "220": "Italy", "221": "Malta", "222": "Finland",
  "225": "Austria", "228": "Serbia", "230": "Greece", "233": "Cyprus", "234": "Turkey", "241": "Croatia", "242": "Slovenia",
  "243": "Bosnia and Herzegovina", "244": "North Macedonia", "247": "Montenegro", "248": "Kosovo", "249": "Faroe Islands (Denmark)",
  "250": "Vatican City",
  // North America
  "301": "Greenland (Denmark)", "302": "Canada", "303": "St.Pierre and Miquelon (France)", "304": "United States of America",
  // Middle and South America
  "305": "Mexico", "306": "Guatemala", "307": "Honduras", "308": "Belize", "309": "El Salvador", "310": "Nicaragua", "311": "Costa Rica",
  "312": "Panama", "314": "Bermuda (UK)", "315": "The Bahamas", "316": "Jamaica", "317": "Turks, and Caicos Islands (UK)", "319": "Barbados",
  "320": "Trinidad and Tobago", "321": "Cuba", "322": "Haiti", "323": "Dominican Republic", "324": "Puerto Rico (USA)", "325": "US Virgin Islands",
  "326": "Netherlands Antilles", "327": "French West Indies", "328": "Cayman islands (UK)", "329": "Grenada", "330": "St.Lucia",
  "331": "Antigua and Barbuda", "332": "British Virgin Islands", "333": "Dominica", "334": "Monstserrat (UK)", "335": "St.Christopher and Nevis",
  "336": "St.Vincent", "337": "British Anguilla", "338": "St.Barthelemy (France)", "401": "Colombia", "402": "Venezuela", "403": "Guyana",
  "404": "Suriname", "405": "French Guiana", "406": "Ecuador", "407": "Peru", "408": "Bolivia", "409": "Chile", "410": "Brazil", "411": "Paraguay",
  "412": "Uruguay", "413": "Argentina", "414": "Falkland Islands and Dependencies (UK)", "415": "British Antarctic Territory",
  // Africa
  "501": "Morocco", "502": "Ceuta and Melilla (Spain)", "503": "Algeria", "504": "Tunisia", "505": "Libya", "506": "Egypt", "507": "Sudan",
  "508": "West Sahara", "509": "Mauritania", "510": "Senegal", "511": "The Gambia", "512": "Guinea-Bissau", "513": "Guinea", "514": "Sierra Leone",
  "515": "Liberia", "516": "Rep. of Cote d'Ivoire", "517": "Ghana", "518": "Togo", "519": "Benin", "520": "Mali", "521": "Burkina Faso",
  "522": "Cape Verde", "523": "Canary Islands (Spain)", "524": "Nigeria", "525": "Niger", "526": "Rwanda", "527": "Cameroon", "528": "Chad",
  "529": "Central Africa", "530": "Equatorial Guinea", "531": "Gabon", "532": "Republic of Congo", "533": "Democratic Republic of Congo",
  "534": "Burundi", "535": "Angola", "536": "Sao Tome and Principe", "537": "St. Helena Island and Dependencies (UK)", "538": "Ethiopia",
  "539": "Djibouti", "540": "Somalia", "541": "Kenya", "542": "Uganda", "543": "Tanzania", "544": "Seychelles", "545": "Mozambique",
  "546": "Madagascar", "547": "Mauritius", "548": "Reunion (France)", "549": "Zimbabwe", "550": "Namibia", "551": "South Africa", "552": "Lesotho",
  "553": "Malawi", "554": "Zambia", "555": "Botswana", "556": "Eswatini", "557": "British indian Ocean Territories", "558": "Comoros",
  "559": "Eritrea", "560": "Republic of South Sudan",
  // Oceania
  "601": "Australia", "602": "Papua New Guinea", "605": "Other Australian Territories", "606": "New Zealand", "607": "Cook",
  "608": "Tokelau Islands (NZ)", "609": "Niue", "610": "Samoa", "611": "Vanuatu", "612": "Fiji", "613": "Solomon Islands", "614": "Tonga",
  "615": "Kiribati", "616": "Pitcairn (UK)", "617": "Nauru", "618": "New Caledonia (France)", "619": "French Polynesia", "620": "Guam (USA)",
  "621": "American Samoa", "622": "American Oceania", "624": "Tuvalu", "625": "Marshall", "626": "Micronesia",
  "627": "Northern Mariana Islands (USA)", "628": "Palau",
  // Special Area
  "701": "For Order", "702": "Unknown", "703": "Bonded Manufacturing Warehouse,Integrated Hozei Area",
};

/** Codes in the table that are not a country of origin: counted in the total, never ranked. */
export const MOF_SPECIAL = new Set(["701", "702", "703"]);

/** Japan's code for the Republic of Korea. */
export const MOF_KOREA = "103";

/** Short display names where Japan Customs' own is long; everything else is printed as given. */
const MOF_SHORT: Readonly<Record<string, string>> = {
  "103": "Korea",
  "105": "China",
  "205": "UK",
  "304": "US",
  "147": "UAE",
};

export function mofName(code: string): string {
  return MOF_SHORT[code] ?? MOF_COUNTRIES[code] ?? `country code ${code}`;
}

/* ── EU-27 ──────────────────────────────────────────────────────────── */

/** The EU-27 members (EU27_2020): intra-EU partners, outside this measure. */
export const EU27_MEMBERS = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU",
  "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK",
]);

/** The denominator: EU imports from outside the EU. */
export const COMEXT_EXTRA = "EXT_EU27_2020";
/** The intra-EU aggregate: never banked. */
export const COMEXT_INTRA = "INT_EU27_2020";

/**
 * Relative tolerance for "the parts add up to EXT_EU27_2020" — checked by the
 * parser on every file, and by the fold on every stored month. Every month of
 * the 2026-10-07 answer matched to the euro; a hundredth of a percent leaves
 * room for rounding in a re-statement and none for a code that moved.
 */
export const COMEXT_SUM_TOLERANCE = 1e-4;

/**
 * GEONOM's special partner codes: stores and provisions, high seas, and
 * countries not specified (some for commercial or military reasons). Not a
 * country — never ranked, never an "other" origin. QV, QR and QY are their
 * intra-EU forms and are not banked; QA is Qatar and is NOT in this set.
 */
export const COMEXT_SPECIAL = new Set(["QP", "QQ", "QR", "QS", "QU", "QV", "QW", "QX", "QY", "QZ"]);
/** The intra-EU special codes (QV verified: members + QV = INT_EU27_2020 every month). */
export const COMEXT_SPECIAL_INTRA = new Set(["QR", "QV", "QY"]);

/**
 * The United Kingdom's post-2021 split codes (XI Northern Ireland, XU the rest)
 * overlap GB. The 2026-10-07 answer carries GB only. If XI or XU ever carries
 * a value, parseComextCsv stops the run as `layout_changed` (the last bank is
 * kept) until a rule for the UK's split codes is declared; they are classed
 * special here so that, even then, they could never be ranked.
 */
export const COMEXT_UK_SPLIT = new Set(["XI", "XU"]);

export const COMEXT_KOREA = "KR";

export type ComextKind = "aggregate" | "member" | "special" | "origin";

/** What a Comext partner code is. Anything not declared otherwise is an origin. */
export function comextKind(code: string): ComextKind {
  if (code === COMEXT_EXTRA || code === COMEXT_INTRA || code.includes("_")) return "aggregate";
  if (EU27_MEMBERS.has(code)) return "member";
  if (COMEXT_SPECIAL.has(code) || COMEXT_UK_SPLIT.has(code)) return "special";
  return "origin";
}

/** Whether a partner row belongs in the bank: extra-EU trade only. */
export function comextBanked(code: string): boolean {
  if (code === COMEXT_EXTRA) return true;
  const k = comextKind(code);
  if (k === "aggregate" || k === "member") return false;
  return !COMEXT_SPECIAL_INTRA.has(code);
}

/** GEONOM codes that are not ISO 3166 regions, and short forms where the ISO name is long. */
const COMEXT_NAMES: Readonly<Record<string, string>> = {
  KR: "Korea",
  US: "US",
  GB: "UK",
  CN: "China",
  HK: "Hong Kong",
  MO: "Macao",
  TW: "Taiwan",
  VN: "Viet Nam",
  MM: "Myanmar",
  AE: "UAE",
  XC: "Ceuta",
  XL: "Melilla",
  XS: "Serbia",
  XK: "Kosovo",
  XI: "UK (Northern Ireland)",
  XU: "UK (excluding Northern Ireland)",
};

let regionNames: Intl.DisplayNames | null = null;

export function comextName(code: string): string {
  if (COMEXT_NAMES[code]) return COMEXT_NAMES[code];
  if (/^[A-Z]{2}$/.test(code)) {
    try {
      regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
      const n = regionNames.of(code);
      if (n && n !== code) return n.replace(/ & /g, " and ");
    } catch {
      /* fall through */
    }
  }
  return `partner code ${code}`;
}
