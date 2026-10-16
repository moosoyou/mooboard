import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketStatus } from "@/components/MarketStatus";
import { contextSession, type BoardContext } from "../marketSession";

/**
 * The header's market-session label is prerendered at build time. Read on the
 * server, it is the build's session; when the browser's differs, hydration
 * fails (React #418), React renders the whole page again and <html data-theme>
 * is dropped. So the server markup holds no session, whatever the clock says.
 */

const US: BoardContext = { board: "equity", symbol: "AAPL" };
// Wed 14 Oct 2026: 15:00 UTC is 11:00 in New York (open), 03:00 UTC is 23:00 the day before (closed).
const OPEN = new Date("2026-10-14T15:00:00Z");
const CLOSED = new Date("2026-10-14T03:00:00Z");

function serverMarkup(at: Date): string {
  vi.useFakeTimers();
  vi.setSystemTime(at);
  const client = new QueryClient();
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MarketStatus, { streaming: false, lastUpdate: 0, context: US })));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("MarketStatus on the server", () => {
  it("the two clocks really are two sessions", () => {
    expect(contextSession(US, OPEN).state).toBe("open");
    expect(contextSession(US, CLOSED).state).toBe("closed");
  });

  it("renders no session label, so the markup is the same at any hour", () => {
    const open = serverMarkup(OPEN);
    const closed = serverMarkup(CLOSED);
    expect(open).toBe(closed);
    expect(open).not.toMatch(/US equities/);
    expect(open).not.toMatch(/Open|Closed/);
    // The data-mode badge is not clock-bound and stays.
    expect(open).toMatch(/DELAYED/);
  });
});
