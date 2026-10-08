/**
 * Raw best-seller pages: trimming one for storage, and reading its sidebar.
 * Pure string work, no I/O — shared by the cron route and the tests.
 *
 * WHY TRIM. A best-seller page is ~440 KB of HTML, ~117 KB gzipped, almost all
 * of it scripts, styles and site chrome. The broad lists keep their pages whole
 * (13 lanes, two pages each, ~2.8 MB a day). The category lists would add a
 * page a list a day and fill Supabase's free 1 GB within months, so their
 * pages are banked TRIMMED to the three parts anything has ever been read
 * from — 8 to 12 KB gzipped:
 *
 *   - the ladder: the `data-client-recs-list` attribute (rank → ASIN);
 *   - the product cards: the grid list holding the ~30 server-rendered cards
 *     (title, rating, ratings count, image), scripts and styles removed;
 *   - the sidebar: Amazon's best-seller navigation tree, which names the
 *     list's child lists and their IDs (how the next lists are found).
 *
 * The test that matters: `parsePage` reads a trimmed page exactly as it reads
 * the whole one — every ladder and every card's detail identical — and the
 * sidebar's child links are the same. Checked on 95 distinct pages banked in
 * kb-raw between 2026-09-20 and 2026-10-06 (every node and marketplace,
 * failed lanes included); the tests pin it on banked pages. A page the trim
 * cannot find its parts in — a bot check, an empty page — is returned WHOLE:
 * a page that failed is evidence, and is never cut.
 */

const NON_CONTENT = /<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<noscript\b[\s\S]*?<\/noscript>/gi;
const LADDER_ATTR = /data-client-recs-list="[^"]*"/;
const TITLE = /<title\b[^>]*>[^<]*<\/title>/i;

/** Index just past the element opening at `start`, counting nested `tag`s; -1
 *  when the markup never closes it. */
function elementEnd(html: string, start: number, tag: string): number {
  const re = new RegExp(`<${tag}\\b|</${tag}\\s*>`, "gi");
  re.lastIndex = start;
  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[0][1] === "/") {
      depth -= 1;
      if (depth === 0) return m.index + m[0].length;
    } else depth += 1;
  }
  return -1;
}

/** The sidebar tree's outer list. Its class is the one locale-independent
 *  handle: the wrapper's aria-label is translated ("Navigation Tree" in
 *  English only), and the same class name also appears inside a <style>. */
const NAV_ROOT = /<ul\b[^>]*class="[^"]*zg-browse-root[^"]*"/;

/** The page's sidebar navigation tree, or null when it has none. */
function navTree(html: string): string | null {
  const m = NAV_ROOT.exec(html);
  if (!m) return null;
  const end = elementEnd(html, m.index, "ul");
  return end > m.index ? html.slice(m.index, end) : null;
}

/** Marks a page as trimmed, so nobody reading kb-raw mistakes it for whole. */
export const TRIM_MARK = "<!-- kb-trim v1: title + navigation + ladder + product cards; scripts and styles removed -->";

/**
 * The page cut to its title, sidebar, ladder and product cards — or the page
 * itself, whole, when any of the ladder or the card list cannot be found.
 */
export function trimBestsellerPage(html: string): string {
  const ladder = LADDER_ATTR.exec(html);
  const firstCard = html.indexOf('data-asin="');
  if (!ladder || firstCard < 0) return html;
  const listStart = html.lastIndexOf("<ol", firstCard);
  const listEnd = listStart < 0 ? -1 : elementEnd(html, listStart, "ol");
  if (listEnd < 0 || html.indexOf('data-asin="', listEnd) >= 0) return html; // a card outside the list: keep it all
  const nav = navTree(html);
  return [
    "<!doctype html>",
    TRIM_MARK,
    TITLE.exec(html)?.[0] ?? "",
    nav ? nav.replace(NON_CONTENT, "") : "",
    `<div ${ladder[0]}>`,
    html.slice(listStart, listEnd).replace(NON_CONTENT, ""),
    "</div>",
  ].join("\n");
}

export interface NavLink {
  /** Amazon's browse-node ID of the linked list. */
  id: string;
  /** The link text, entities decoded. */
  label: string;
  /** The node the sidebar names as this list's parent (from the link's ref). */
  parent: string;
  /** The address's slug where the site uses one (US, UK), e.g.
   *  "Best-Sellers-Beauty-Face-Sunscreens". */
  slug?: string;
}

const NAV_CHILD =
  /<a href="(?:\/([^"/]*)\/zgbs|\/gp\/bestsellers)\/beauty\/(\d+)\/ref=zg_bs_nav_beauty_\d+_(\d+|beauty)">([^<]+)<\/a>/g;

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();

/**
 * The child lists the sidebar offers under the page's own list: the links
 * whose ref is `zg_bs_nav_beauty_<depth>_<parent>`. Ancestors use
 * `zg_bs_unv_…` and are not children. US and UK write the address with a slug
 * (/Best-Sellers-…/zgbs/beauty/<id>/), the other sites as
 * /gp/bestsellers/beauty/<id>/.
 */
export function navChildren(html: string): NavLink[] {
  const out: NavLink[] = [];
  for (const m of html.matchAll(NAV_CHILD)) {
    out.push({ id: m[2], label: decode(m[4]), parent: m[3], ...(m[1] ? { slug: m[1] } : {}) });
  }
  return out;
}
