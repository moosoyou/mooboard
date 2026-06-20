"use client";

import { useEffect, useState } from "react";

export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!now) return <span className="num text-text-dim text-xs">—</span>;

  const et = now.toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const date = now.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "2-digit",
    weekday: "short",
  });

  // Rough US market session indicator (ET).
  const etHour = Number(
    now.toLocaleString("en-US", {
      timeZone: "America/New_York",
      hour: "2-digit",
      hour12: false,
    }),
  );
  const etMin = Number(
    now.toLocaleString("en-US", { timeZone: "America/New_York", minute: "2-digit" }),
  );
  const mins = etHour * 60 + etMin;
  const day = now.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
  });
  const weekend = day === "Sat" || day === "Sun";
  let session = "CLOSED";
  let dot = "var(--down)";
  if (!weekend) {
    if (mins >= 570 && mins < 960) {
      session = "OPEN";
      dot = "var(--up)";
    } else if (mins >= 240 && mins < 570) {
      session = "PRE";
      dot = "var(--accent)";
    } else if (mins >= 960 && mins < 1200) {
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
        <span className="text-text-dim tracking-wide">{session}</span>
      </span>
      <span className="num text-text-dim">{date}</span>
      <span className="num text-text font-medium">{et}</span>
      <span className="text-text-faint">ET</span>
    </div>
  );
}
