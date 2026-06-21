"use client";

import { useEffect, useState } from "react";

const TZ = "Asia/Seoul";

export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!now) return <span className="num text-text-dim text-xs">—</span>;

  const time = now.toLocaleTimeString("en-US", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const date = now.toLocaleDateString("en-US", {
    timeZone: TZ,
    month: "short",
    day: "2-digit",
    weekday: "short",
  });

  // Korea Exchange (KRX) session, in KST.
  const hour = Number(
    now.toLocaleString("en-US", { timeZone: TZ, hour: "2-digit", hour12: false }),
  );
  const min = Number(
    now.toLocaleString("en-US", { timeZone: TZ, minute: "2-digit" }),
  );
  const mins = (hour % 24) * 60 + min;
  const day = now.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" });
  const weekend = day === "Sat" || day === "Sun";

  let session = "CLOSED";
  let dot = "var(--down)";
  if (!weekend) {
    if (mins >= 540 && mins < 930) {
      // 09:00–15:30
      session = "OPEN";
      dot = "var(--up)";
    } else if (mins >= 510 && mins < 540) {
      // 08:30–09:00 pre-market call auction
      session = "PRE";
      dot = "var(--accent)";
    } else if (mins >= 930 && mins < 960) {
      // 15:30–16:00 after-hours
      session = "AFTER";
      dot = "var(--accent)";
    }
  }

  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="flex items-center gap-1.5">
        <span
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ background: dot, boxShadow: `0 0 6px ${dot}` }}
        />
        <span className="text-text-dim tracking-wide" title="Korea Exchange session">
          {session}
        </span>
      </span>
      <span className="num text-text-dim">{date}</span>
      <span className="num text-text font-medium">{time}</span>
      <span className="text-text-faint">KST</span>
    </div>
  );
}
