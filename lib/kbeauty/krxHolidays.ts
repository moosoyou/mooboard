import type { KrxHolidays } from "./equityIndex";
import { APPROXIMATE_YEARS, EXCHANGE_HOLIDAYS, HOLIDAY_HORIZON } from "@/lib/marketHolidays.generated";

/**
 * The KRX holidays the exchange has PUBLISHED — shared by the equity-index and
 * companies routes, which run the same price fold. The generated file also
 * carries rule-derived later years (APPROXIMATE_YEARS); those are left out of
 * the horizon, so a guessed holiday can never delete a real session.
 */
export function publishedKrxHolidays(): KrxHolidays {
  const approx = new Set(APPROXIMATE_YEARS.kr ?? []);
  let end = HOLIDAY_HORIZON.start - 1;
  for (let y = HOLIDAY_HORIZON.start; y <= HOLIDAY_HORIZON.end && !approx.has(y); y++) end = y;
  return { dates: new Set(EXCHANGE_HOLIDAYS.kr ?? []), horizon: { start: HOLIDAY_HORIZON.start, end } };
}
