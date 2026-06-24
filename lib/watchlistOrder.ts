export function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/** Add/select one symbol at the front. Existing symbols move to front instead of duplicating. */
export function prependSymbol(symbols: string[], symbol: string): string[] {
  const sym = normalizeSymbol(symbol);
  if (!sym) return symbols;
  return [sym, ...symbols.filter((s) => s !== sym)];
}

/** Prepend new unique symbols in input order; existing symbols keep their order. */
export function prependNewSymbols(symbols: string[], incoming: string[]): string[] {
  const clean = [...new Set(incoming.map(normalizeSymbol).filter(Boolean))];
  const fresh = clean.filter((s) => !symbols.includes(s));
  return [...fresh, ...symbols];
}
