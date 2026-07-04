"use client";

import { useState } from "react";

/**
 * Copy-to-clipboard share block for the weekly digest. The share text is built
 * server-side (pure buildShareText) and passed in verbatim — this client island
 * only shows it and copies it, so the factual, source-tagged content stays the
 * single source of truth. No editorializing here either.
 */
export function DigestShareButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-panel">
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-dim">Share block</span>
        <button
          type="button"
          onClick={copy}
          aria-live="polite"
          className="rounded border border-border px-2.5 py-1 text-[10px] uppercase tracking-wider text-text-dim hover:border-border-strong hover:text-text"
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap px-3 py-2.5 text-[11px] leading-relaxed text-text-dim">
        {text}
      </pre>
    </div>
  );
}
