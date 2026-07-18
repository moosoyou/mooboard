/**
 * Minimal, dependency-free RSS 2.0 item extractor for the FDA-press and
 * EMA-news feeds. Deliberately small: both feeds are well-formed, and we only
 * need title/link/pubDate/guid/description per item. CDATA sections are
 * unwrapped; entities are NOT fully decoded (titles are display text; the few
 * named entities the feeds use are handled).
 *
 * Kept pure (string in → items out) so the parser is unit-testable offline.
 */

export interface RssItem {
  title: string;
  link: string | null;
  pubDate: string | null; // raw RSS date string; caller parses
  guid: string | null;
  description: string | null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

/** Unwrap a CDATA section if present, else return the raw inner text. */
function unwrapCdata(inner: string): string {
  const m = inner.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return m ? m[1] : inner;
}

/** Pull the inner text of the first `<tag>` in `block`; null when absent. */
function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  if (!m) return null;
  const text = decodeEntities(unwrapCdata(m[1]).trim());
  return text.length > 0 ? text : null;
}

/**
 * Extract RSS items from a feed body. Fault-tolerant: a malformed item is
 * skipped rather than failing the whole parse (one bad item must not starve
 * the rest of the feed).
 */
export function parseRssItems(xml: string, maxItems = 50): RssItem[] {
  const items: RssItem[] = [];
  const re = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null && items.length < maxItems) {
    const block = m[1];
    const title = tag(block, "title");
    if (!title) continue; // an item without a title can't be displayed honestly
    items.push({
      title,
      link: tag(block, "link"),
      pubDate: tag(block, "pubDate"),
      guid: tag(block, "guid"),
      description: tag(block, "description"),
    });
  }
  return items;
}
