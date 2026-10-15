/**
 * The codes the import-share view reads, and what each one is. Pure and
 * dependency-free, so the source parsers, the fold, the backfill and the tests
 * all read ONE declaration.
 *
 * THREE IMPORTERS, EACH IN ITS OWN CODES. Nothing is translated between them:
 * a share is computed inside one importer's statistics, so Japan's origins stay
 * Japan Customs' three-digit country codes, the EU's stay Eurostat's GEONOM
 * partner codes and the US's stay the Census Bureau's four-digit Schedule C
 * codes, as banked. Names are attached only for display.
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
