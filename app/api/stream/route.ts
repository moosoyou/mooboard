import { NextRequest } from "next/server";
import { getFinnhubKey } from "@/lib/providers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events proxy for Finnhub's trade WebSocket.
 * The API key never leaves the server — the browser only sees an SSE stream of
 * { symbol, price, t } trade ticks. Falls back to nothing (client keeps polling)
 * when no key is configured or the upstream socket can't connect.
 */
export async function GET(req: NextRequest) {
  const symbolsParam = req.nextUrl.searchParams.get("symbols") ?? "";
  const symbols = symbolsParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 40);

  const key = getFinnhubKey();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let ws: WebSocket | null = null;
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        try {
          ws?.close();
        } catch {
          /* ignore */
        }
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      };

      // Keep the connection alive through proxies.
      heartbeat = setInterval(() => send("ping", { t: Date.now() }), 15000);

      send("status", { streaming: !!key, symbols });

      if (key && symbols.length) {
        try {
          ws = new WebSocket(`wss://ws.finnhub.io?token=${key}`);
          ws.onopen = () => {
            for (const s of symbols) {
              ws?.send(JSON.stringify({ type: "subscribe", symbol: s }));
            }
          };
          ws.onmessage = (msg) => {
            try {
              const parsed = JSON.parse(msg.data as string);
              if (parsed.type === "trade" && Array.isArray(parsed.data)) {
                for (const t of parsed.data) {
                  send("trade", { symbol: t.s, price: t.p, t: t.t });
                }
              }
            } catch {
              /* ignore malformed frames */
            }
          };
          ws.onerror = () => send("status", { streaming: false });
        } catch {
          send("status", { streaming: false });
        }
      }

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
