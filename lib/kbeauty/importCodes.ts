/**
 * The codes the import-share view reads, and what each one is. Pure and
 * dependency-free, so the source parsers, the fold, the backfill and the tests
 * all read ONE declaration.
 *
 * FOUR IMPORTERS, EACH IN ITS OWN CODES. Nothing is translated between them:
 * a share is computed inside one importer's statistics, so Japan's origins stay
 * Japan Customs' three-digit country codes, the EU's stay Eurostat's GEONOM
 * partner codes, the US's stay the Census Bureau's four-digit Schedule C
 * codes and Australia's the ABS's alpha country codes, as banked. Names are
 * attached only for display.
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
 *  · US (Census Bureau, timeseries/intltrade/imports/hs): the denominator is
 *    the published "TOTAL FOR ALL COUNTRIES" (code "-"). Asked for with
 *    SUMMARY_LVL=DET, the answer carries that total and one row per country
 *    of origin, four digits; the Census Bureau's country groupings (the EU,
 *    OECD, NATO, Pacific Rim, APEC, the continents …) are SUMMARY_LVL=CGP,
 *    codes "00nn" and "nXXX", and are never asked for. Verified on the
 *    2026-10-12 answers (every month Jan 2010–Aug 2026, to the dollar): the
 *    countries add up to the total. The US has no special code — where the
 *    origin cannot be determined, the Census Bureau credits the country of
 *    shipment — so every row but the total is a country.
 *  · Australia (ABS International Merchandise Trade, as republished on the
 *    National Freight Data Hub): every row is one origin's goods through one
 *    port pair, mode and state — "all origins" is the sum of every row, as for
 *    Japan, with no published total. Re-imports and the unknown-country codes
 *    count in that total but are never ranked (NFDH_SPECIAL).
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

/* ── US ───────────────────────────────────────────────────────────── */

/**
 * The Census Bureau's country codes (Schedule C), with the names it gives
 * them — https://www.census.gov/foreign-trade/schedules/c/country.txt, read
 * 2026-10-12 (241 codes), plus 2771 Netherlands Antilles, which the list no
 * longer carries but the 2010 answers do. The API's CTY_CODE column carries
 * the code.
 */
export const CENSUS_COUNTRIES: Readonly<Record<string, string>> = {
  // North America
  "1000": "United States of America", "1010": "Greenland", "1220": "Canada", "1610": "Saint Pierre and Miquelon",
  // Central America and the Caribbean
  "2010": "Mexico", "2050": "Guatemala", "2080": "Belize", "2110": "El Salvador", "2150": "Honduras", "2190": "Nicaragua", "2230": "Costa Rica",
  "2250": "Panama", "2320": "Bermuda", "2360": "Bahamas", "2390": "Cuba", "2410": "Jamaica", "2430": "Turks and Caicos Islands",
  "2440": "Cayman Islands", "2450": "Haiti", "2470": "Dominican Republic", "2481": "Anguilla", "2482": "British Virgin Islands",
  "2483": "Saint Kitts and Nevis", "2484": "Antigua and Barbuda", "2485": "Montserrat", "2486": "Dominica", "2487": "Saint Lucia",
  "2488": "Saint Vincent and the Grenadines", "2489": "Grenada", "2720": "Barbados", "2740": "Trinidad and Tobago", "2771": "Netherlands Antilles",
  "2774": "Sint Maarten", "2777": "Curacao", "2779": "Aruba", "2831": "Guadeloupe", "2839": "Martinique",
  // South America
  "3010": "Colombia", "3070": "Venezuela", "3120": "Guyana", "3150": "Suriname", "3170": "French Guiana", "3310": "Ecuador", "3330": "Peru",
  "3350": "Bolivia", "3370": "Chile", "3510": "Brazil", "3530": "Paraguay", "3550": "Uruguay", "3570": "Argentina",
  "3720": "Falkland Islands (Islas Malvinas)",
  // Europe
  "4000": "Iceland", "4010": "Sweden", "4031": "Svalbard and Jan Mayen", "4039": "Norway", "4050": "Finland", "4091": "Faroe Islands",
  "4099": "Denmark, except Greenland", "4120": "United Kingdom", "4190": "Ireland", "4210": "Netherlands", "4231": "Belgium", "4239": "Luxembourg",
  "4271": "Andorra", "4272": "Monaco", "4279": "France", "4280": "Germany (Federal Republic of Germany)", "4330": "Austria",
  "4351": "Czech Republic", "4359": "Slovakia", "4370": "Hungary", "4411": "Liechtenstein", "4419": "Switzerland", "4470": "Estonia",
  "4490": "Latvia", "4510": "Lithuania", "4550": "Poland", "4621": "Russia", "4622": "Belarus", "4623": "Ukraine", "4631": "Armenia",
  "4632": "Azerbaijan", "4633": "Georgia", "4634": "Kazakhstan", "4635": "Kyrgyzstan", "4641": "Moldova (Republic of Moldova)", "4642": "Tajikistan",
  "4643": "Turkmenistan", "4644": "Uzbekistan", "4700": "Spain", "4710": "Portugal", "4720": "Gibraltar", "4730": "Malta", "4751": "San Marino",
  "4752": "Holy See (Vatican City)", "4759": "Italy", "4791": "Croatia", "4792": "Slovenia", "4793": "Bosnia and Herzegovina",
  "4794": "North Macedonia", "4801": "Serbia", "4803": "Kosovo", "4804": "Montenegro", "4810": "Albania", "4840": "Greece", "4850": "Romania",
  "4870": "Bulgaria", "4890": "Turkey", "4910": "Cyprus",
  // Asia
  "5020": "Syria (Syrian Arab Republic)", "5040": "Lebanon", "5050": "Iraq", "5070": "Iran", "5081": "Israel",
  "5082": "Gaza Strip administered by Israel", "5083": "West Bank administered by Israel", "5110": "Jordan", "5130": "Kuwait",
  "5170": "Saudi Arabia", "5180": "Qatar", "5200": "United Arab Emirates", "5210": "Yemen (Republic of Yemen)", "5230": "Oman", "5250": "Bahrain",
  "5310": "Afghanistan", "5330": "India", "5350": "Pakistan", "5360": "Nepal", "5380": "Bangladesh", "5420": "Sri Lanka", "5460": "Burma (Myanmar)",
  "5490": "Thailand", "5520": "Vietnam", "5530": "Laos (Lao People's Democratic Republic)", "5550": "Cambodia", "5570": "Malaysia",
  "5590": "Singapore", "5600": "Indonesia", "5601": "Timor-Leste", "5610": "Brunei", "5650": "Philippines", "5660": "Macao", "5682": "Bhutan",
  "5683": "Maldives", "5700": "China", "5740": "Mongolia", "5790": "North Korea (Democratic People's Republic of Korea)",
  "5800": "South Korea (Republic of Korea)", "5820": "Hong Kong", "5830": "Taiwan", "5880": "Japan",
  // Australia and Oceania
  "6021": "Australia", "6022": "Norfolk Island", "6023": "Cocos (Keeling) Islands", "6024": "Christmas Island (in the Indian Ocean)",
  "6029": "Heard Island and McDonald Islands", "6040": "Papua New Guinea", "6141": "New Zealand", "6142": "Cook Islands", "6143": "Tokelau",
  "6144": "Niue", "6150": "Samoa (Western Samoa)", "6223": "Solomon Islands", "6224": "Vanuatu", "6225": "Pitcairn Islands", "6226": "Kiribati",
  "6227": "Tuvalu", "6412": "New Caledonia", "6413": "Wallis and Futuna", "6414": "French Polynesia", "6810": "Marshall Islands",
  "6820": "Micronesia, Federated States of", "6830": "Palau", "6862": "Naoero", "6863": "Fiji", "6864": "Tonga",
  // Africa
  "7140": "Morocco", "7210": "Algeria", "7230": "Tunisia", "7250": "Libya", "7290": "Egypt", "7321": "Sudan", "7323": "South Sudan",
  "7370": "Western Sahara", "7380": "Equatorial Guinea", "7410": "Mauritania", "7420": "Cameroon", "7440": "Senegal", "7450": "Mali",
  "7460": "Guinea", "7470": "Sierra Leone", "7480": "Cote d'Ivoire", "7490": "Ghana", "7500": "Gambia", "7510": "Niger", "7520": "Togo",
  "7530": "Nigeria", "7540": "Central African Republic", "7550": "Gabon", "7560": "Chad", "7580": "Saint Helena", "7600": "Burkina Faso",
  "7610": "Benin", "7620": "Angola", "7630": "Congo, Republic of the Congo", "7642": "Guinea-Bissau", "7643": "Cabo Verde",
  "7644": "Sao Tome and Principe", "7650": "Liberia", "7660": "Congo, Democratic Republic of the Congo", "7670": "Burundi",
  "7690": "Rwanda", "7700": "Somalia", "7741": "Eritrea", "7749": "Ethiopia", "7770": "Djibouti", "7780": "Uganda", "7790": "Kenya",
  "7800": "Seychelles", "7810": "British Indian Ocean Territory", "7830": "Tanzania (United Republic of Tanzania)", "7850": "Mauritius",
  "7870": "Mozambique", "7880": "Madagascar", "7881": "Mayotte", "7890": "Comoros", "7904": "Reunion", "7905": "French Southern and Antarctic Lands",
  "7910": "South Africa", "7920": "Namibia", "7930": "Botswana", "7940": "Zambia", "7950": "Eswatini", "7960": "Zimbabwe", "7970": "Malawi",
  "7990": "Lesotho",
  // US territories: within or beside the US customs territory, not foreign origins in this table
  "9030": "Puerto Rico", "9110": "Virgin Islands of the United States", "9350": "Guam", "9510": "American Samoa", "9610": "Northern Mariana Islands",
  "9800": "United States Minor Outlying Islands",
};

/** The published total over every country of origin: the US denominator. */
export const CENSUS_TOTAL = "-";

/** The US code for the Republic of Korea ("KOREA, SOUTH"). */
export const CENSUS_KOREA = "5800";

/**
 * Relative tolerance for "the countries add up to the published total" —
 * checked by the parser on every answer, and by the fold on every stored
 * month, as for the EU-27. Every month of the 2026-10-12 answers matched to
 * the dollar.
 */
export const CENSUS_SUM_TOLERANCE = 1e-4;

export type CensusKind = "total" | "origin" | "grouping";

/**
 * What a Census code is: the total, a country (four digits, 1000-9999, as
 * every Schedule C code is), or anything else — a grouping ("0003" the EU,
 * "4XXX" Europe …), never banked.
 */
export function censusKind(code: string): CensusKind {
  if (code === CENSUS_TOTAL) return "total";
  return /^[1-9]\d{3}$/.test(code) ? "origin" : "grouping";
}

/** Short display names where the Census Bureau's own is long or reads differently from the other blocks; everything else is printed as given. */
const CENSUS_SHORT: Readonly<Record<string, string>> = {
  "1000": "US",
  "3720": "Falkland Islands",
  "4099": "Denmark",
  "4120": "UK",
  "4280": "Germany",
  "4641": "Moldova",
  "4752": "Vatican City",
  "5020": "Syria",
  "5200": "UAE",
  "5210": "Yemen",
  "5460": "Myanmar",
  "5520": "Viet Nam",
  "5530": "Laos",
  "5700": "China",
  "5790": "North Korea",
  "5800": "Korea",
  "6024": "Christmas Island",
  "6150": "Samoa",
  "6820": "Micronesia",
  "6862": "Nauru",
  "7630": "Republic of Congo",
  "7660": "Democratic Republic of Congo",
  "7830": "Tanzania",
};

export function censusName(code: string): string {
  return CENSUS_SHORT[code] ?? CENSUS_COUNTRIES[code] ?? `country code ${code}`;
}

/* ── Australia ──────────────────────────────────────────────────────── */

/**
 * The ABS's country codes (Standard Australian Classification of Countries,
 * alpha codes) as the National Freight Data Hub's import files carry them,
 * with the names they give — the monthly file's country_description (read
 * 2026-10-19, every code in it) where it has the code, else the quarterly
 * file's decode list (abs_int_merch_trade_decode_files/country.csv, 270
 * codes, frozen in Sep 2022). The decode list's aggregates (NFDH_AGGREGATES)
 * are not countries and are left out here. The monthly file's own names are
 * the 2024 SACC's ("Czechia", "Turkiye", "Eswatini"); the codes were checked
 * across the ABS's change of 1 Jan 2024: RKOR, CHIN, USA, FRAN and every other
 * origin of SITC 553.20 keep their code on both sides.
 */
export const NFDH_COUNTRIES: Readonly<Record<string, string>> = {
  "AFGH": "Afghanistan", "AFZ": "Aust Fishing Zone", "AGUA": "Antigua and Barbuda", "ALBA": "Albania", "ALGR": "Algeria",
  "ANCA": "Australian Antarctic Terr", "ANGA": "Anguilla", "ANGO": "Angola", "ANTC": "Antarctica", "ANTI": "Netherlands Antilles",
  "ARGE": "Argentina", "ARMN": "Armenia", "ARYE": "Yemen Arab Republic", "ASTA": "Austria", "AUST": "Australia (Re-imports)",
  "AZBJ": "Azerbaijan", "BADE": "Bangladesh", "BAHA": "Bahamas", "BARB": "Barbados", "BELA": "Belarus", "BELE": "Belize", "BELG": "Belgium",
  "BENR": "Benin", "BGUI": "Guinea-Bissau", "BHRN": "Bahrain", "BHUT": "Bhutan", "BIOT": "Brit.Ind.Ocean Territory",
  "BLGM": "Belgium-Luxembourg", "BMDA": "Bermuda", "BOHR": "Bosnia and Herzegovina", "BOLI": "Bolivia", "BOTS": "Botswana", "BRAZ": "Brazil",
  "BRND": "Burundi", "BRUN": "Brunei Darussalam", "BULG": "Bulgaria", "BURK": "Burkina Faso", "BURM": "Myanmar",
  "BVIR": "Virgin Islands, British", "CAE": "Central African Republic", "CAN": "Canada", "CAYM": "Cayman Islands",
  "CEAR": "Central African Repub", "CHAD": "Chad", "CHIN": "China (excludes SARs and Taiwan)", "CHLE": "Chile", "CHRI": "Christmas Island",
  "CMBD": "Cambodia", "CMRO": "Comoros, Republic of", "CNAV": "Country not available", "CNPG": "Ctry not avail Persian Gulf",
  "CNRS": "Ctry not avail Red Sea", "COBR": "Congo", "COCO": "Cocos (Keeling) Island", "COMB": "Colombia", "CONF": "Country Conf Alumina",
  "COOK": "Cook Islands", "COST": "Costa Rica", "CROA": "Croatia", "CUBA": "Cuba", "CVER": "Cape Verde", "CYPR": "Cyprus",
  "CZEC": "Czech and Slovak Fed Rep", "CZEH": "Czechia", "DENM": "Denmark (includes Greenland and Faroe Islands)", "DJIB": "Djibouti",
  "DMCA": "Dominica", "DOMI": "Dominican Republic", "ECUA": "Ecuador", "EGUI": "Equatorial Guinea", "EGYP": "Egypt", "ERIT": "Eritrea",
  "ESTO": "Estonia", "ETHI": "Ethiopia", "ETMR": "Timor-Leste", "FALK": "Falkland Islands", "FCAM": "Cameroon", "FGMY": "Germany",
  "FIJI": "Fiji", "FINL": "Finland", "FRAN": "France (includes Andorra and Monaco)", "FRGU": "French Guiana",
  "FSAT": "French Sth Antarct Terr", "FSTE": "French Southern Territory", "FWIN": "French Antilles (Guadeloupe and Martinique)",
  "FYRM": "North Macedonia", "GABO": "Gabon", "GAMB": "Gambia", "GDR": "German Democratic Rep", "GERG": "Georgia", "GHAN": "Ghana",
  "GIBR": "Gibraltar", "GMLA": "Guatemala", "GNDA": "Grenada", "GREE": "Greece", "GUAM": "Guam", "GUIN": "Guinea", "GUYA": "Guyana",
  "HAIT": "Haiti", "HDRS": "Honduras", "HGRY": "Hungary", "HONG": "Hong Kong (SAR of China)", "ICEL": "Iceland", "INDO": "Indonesia",
  "INIA": "India", "IRAQ": "Iraq", "IRE": "Ireland", "ISRA": "Israel", "ITAL": "Italy (includes Holy See and San Marino)",
  "IVOR": "Cote d'Ivoire", "IWAS": "International Waters", "JAP": "Japan", "JMCA": "Jamaica", "JORD": "Jordan",
  "JSIS": "Johnston and Sand Island", "KAMP": "Kampuchea", "KAZA": "Kazakhstan", "KENY": "Kenya", "KIRI": "Kiribati",
  "KRDR": "Korea, Dem People's Rep", "KUWA": "Kuwait", "KYRG": "Kyrgyzstan", "LAOS": "Laos", "LATV": "Latvia", "LBYA": "Libya",
  "LEBA": "Lebanon", "LESO": "Lesotho", "LIBE": "Liberia", "LITH": "Lithuania", "LUX": "Luxembourg", "MACA": "Macau (SAR of China)",
  "MALI": "Mali", "MARS": "Marshall Islands", "MASY": "Madagascar", "MAUS": "Mauritius", "MDOV": "Moldova", "MEXI": "Mexico",
  "MICR": "Micronesia Fed States of", "MIDW": "Midway Islands", "MLAY": "Malaysia", "MLDV": "Maldives", "MLTA": "Malta", "MLWI": "Malawi",
  "MNGL": "Mongolia", "MONT": "Montserrat", "MORO": "Morocco", "MOZA": "Mozambique", "MRNS": "Marianas Northern", "MRTN": "Mauritania",
  "MTEN": "Montenegro", "NAMI": "Namibia", "NAUR": "Nauru", "NCAL": "New Caledonia", "NCD": "No Country Details", "NEPA": "Nepal",
  "NETH": "Netherlands", "NGRA": "Nigeria", "NICA": "Nicaragua", "NIGE": "Niger", "NIUE": "Niue", "NORF": "Norfolk Island", "NWAY": "Norway",
  "NZ": "New Zealand", "OAPI": "U.S. Misc Pacific Islnds", "OILS": "Oil-blended in Bond", "OMAN": "Oman", "ORDR": "For Orders",
  "PAKI": "Pakistan", "PALA": "Palestine, Terr Admin By", "PALU": "Palau", "PERU": "Peru", "PHIL": "Philippines",
  "PIER": "St Pierre and Miquelon", "PITC": "Pitcairn Island", "PLYN": "French Polynesia", "PNCZ": "Panama Canal Zone",
  "PNG": "Papua New Guinea", "PNMA": "Panama", "POLA": "Poland", "PORT": "Portugal", "PRGY": "Paraguay", "PSIA": "Iran", "QATA": "Qatar",
  "REUN": "Reunion", "RICO": "Puerto Rico", "RKOR": "Korea, Republic of (South)", "ROSS": "Ross Dependency", "ROUM": "Romania",
  "RUSS": "Russian Federation", "RWAN": "Rwanda", "SAFR": "South Africa", "SALV": "El Salvador", "SAMO": "Samoa, American",
  "SAOT": "Sao Tome and Principe", "SARA": "Western Sahara", "SAUD": "Saudi Arabia", "SENE": "Senegal", "SERB": "Serbia", "SEYC": "Seychelles",
  "SHIP": "Ship & Aircraft Stores", "SING": "Singapore", "SLEO": "Sierra Leone", "SLOV": "Slovenia", "SOLO": "Solomon Islands",
  "SOML": "Somalia", "SPAI": "Spain", "SRIL": "Sri Lanka", "SRNM": "Suriname", "SSUD": "South Sudan", "STCH": "St. Chris Nevi Anguilla",
  "STCN": "St Christopher and Nevis", "STHE": "St. Helena", "STLU": "St. Lucia", "STVI": "St. Vincent & Grenadines", "SUDA": "Former Sudan",
  "SUDN": "Sudan", "SVAK": "Slovakia", "SWED": "Sweden", "SWIT": "Switzerland (includes Liechtenstein)", "SWZI": "Eswatini", "SYRI": "Syria",
  "TAIW": "Taiwan", "TAJI": "Tajikistan", "TANZ": "Tanzania", "THAI": "Thailand", "TNGA": "Tonga", "TOGO": "Togo", "TOKI": "Tokelau",
  "TRCA": "Turks and Caicos Islands", "TRIN": "Trinidad and Tobago", "TTPI": "Trust Territory Pac Isld", "TUNI": "Tunisia", "TURK": "Turkiye",
  "TURS": "Turkmenistan", "TUVA": "Tuvalu", "UAEM": "United Arab Emirates", "UGAN": "Uganda",
  "UK": "United Kingdom, Channel Islands and Isle of Man, nfd", "UKRA": "Ukraine", "UNID": "Unidentified", "UNKN": "Country Unknown",
  "URUG": "Uruguay", "USA": "United States of America", "USOI": "Polynesia (excludes Hawaii), nec", "USSR": "U.S.S.R.", "UZBK": "Uzbekistan",
  "VANU": "Vanuatu", "VENZ": "Venezuela", "VIET": "Vietnam", "VIRG": "Virgin Islands, United States", "VOLT": "Burkina Faso (Upper Volta)",
  "WAKE": "Wake Island", "WALL": "Wallis & Futuna Islands", "WSAM": "Samoa", "YEMN": "Yemen", "YUGO": "Serbia and Montenegro",
  "ZAIR": "Dem Rep of Congo, Zaire", "ZIMB": "Zimbabwe", "ZMBA": "Zambia", "ZONA": "Zone of Coop A-Timor Gap",
};

/** The ABS's code for the Republic of Korea; the monthly file names it "Korea, Republic of (South)". */
export const NFDH_KOREA = "RKOR";
/** The name the monthly file must give NFDH_KOREA — a code that moved would rank the wrong country. */
export const NFDH_KOREA_NAME = "Korea, Republic of (South)";

/**
 * Codes that count in Australia's total but are not a country of origin
 * abroad, so they are never ranked or named: Australian re-imports (goods of
 * Australian origin returned — 0.1% of SITC 553.20's value in 2025), the
 * Australian fishing zone, international waters, ship and aircraft stores,
 * for orders, oil blended in bond, and the "country not available /
 * unknown / unidentified / no details / confidential" codes. Only AUST
 * appears under 553.20 in either file (2005–2026).
 */
export const NFDH_SPECIAL = new Set(["AUST", "AFZ", "IWAS", "SHIP", "ORDR", "OILS", "CNAV", "CNPG", "CNRS", "CONF", "NCD", "UNID", "UNKN"]);

/**
 * The decode list's groupings and totals ("#" Total, the EU, the OECD, ASEAN …).
 * The import files carry one row per origin and none of these (checked on both
 * files: no "#" row); a row under one of them would count its members twice, so
 * the parser refuses it (layout_changed).
 */
export const NFDH_AGGREGATES = new Set(["#", "APEC", "ASEA", "DC", "EU", "EU15", "LDC", "OECD", "OPEC", "ST"]);

export type NfdhKind = "origin" | "special" | "aggregate";

/** What an ABS country code is. Anything not declared otherwise is an origin. */
export function nfdhKind(code: string): NfdhKind {
  if (NFDH_AGGREGATES.has(code)) return "aggregate";
  return NFDH_SPECIAL.has(code) ? "special" : "origin";
}

/** Short display names where the ABS's own is long or reads differently from the other blocks; everything else is printed as given. */
const NFDH_SHORT: Readonly<Record<string, string>> = {
  RKOR: "Korea",
  KRDR: "North Korea",
  CHIN: "China",
  USA: "US",
  UK: "UK",
  FRAN: "France",
  ITAL: "Italy",
  DENM: "Denmark",
  SWIT: "Switzerland",
  HONG: "Hong Kong",
  MACA: "Macao",
  UAEM: "UAE",
  VIET: "Viet Nam",
  CZEH: "Czech Republic",
  TURK: "Turkey",
  FWIN: "French Antilles",
  PSIA: "Iran",
  SAMO: "American Samoa",
  VIRG: "US Virgin Islands",
  BVIR: "British Virgin Islands",
  AUST: "Australia (re-imports)",
};

export function nfdhName(code: string): string {
  return NFDH_SHORT[code] ?? NFDH_COUNTRIES[code] ?? `country code ${code}`;
}
