/**
 * Pure formatting of ChEMBL target facts into a compact display label. Kept free
 * of any I/O so it's unit-tested directly. The *targets* are facts from ChEMBL;
 * this layer only decides how to render them — shorthand naming (via
 * targetSynonyms), engager (×CD3) convention, shared-prefix collapse
 * (CDK4 + CDK6 → CDK4/6), and antibody-drug-conjugate labelling (a cytotoxic
 * payload target alongside an antigen → "<antigen> ADC").
 */
import { TARGET_SHORTHAND, PAYLOAD_GENES, prefNameShorthand } from "./targetSynonyms";

export interface MoaTargetFact {
  gene: string | null;
  prefName: string | null;
  actionType?: string | null;
  mechanism?: string | null;
  targetChemblId?: string | null;
}

/** A resolved molecular target for display: the label plus its provenance tier
 * ("chembl" = database-verified; "disclosure" = company-disclosed, citation-gated). */
export interface MoaResult {
  label: string;
  source: "chembl" | "disclosure";
  citation?: { url: string; quote: string };
}

/** One display token per target: gene shorthand, else protein-name shorthand,
 * else the gene symbol, else the protein name. */
function tokenOf(t: MoaTargetFact): string | null {
  if (t.gene) {
    const mapped = TARGET_SHORTHAND[t.gene.toUpperCase()];
    if (mapped) return mapped;
  }
  if (t.prefName) {
    const pn = prefNameShorthand(t.prefName);
    if (pn) return pn;
  }
  return t.gene ?? t.prefName ?? null;
}

/** Collapse same-alpha-prefix numbered tokens: ["CDK4","CDK6"] → "CDK4/6",
 * ["FGFR1","FGFR2","FGFR3"] → "FGFR1/2/3". Returns null if they don't all share
 * one alpha prefix with a numeric tail. */
function collapsePrefix(tokens: string[]): string | null {
  if (tokens.length < 2) return null;
  const parts = tokens.map((t) => /^([A-Za-z][A-Za-z-]*?)(\d.*)$/.exec(t));
  if (parts.some((p) => !p)) return null;
  const prefix = parts[0]![1];
  if (!parts.every((p) => p![1] === prefix)) return null;
  return prefix + parts.map((p) => p![2]).join("/");
}

/** Join already-resolved tokens with engager (×CD3) and prefix-collapse rules. */
function joinTokens(tokens: string[]): string | null {
  if (tokens.length === 0) return null;
  if (tokens.length === 1) return tokens[0];
  const cd3 = tokens.filter((t) => t === "CD3");
  const rest = tokens.filter((t) => t !== "CD3");
  if (cd3.length === 1 && rest.length === 1) return `${rest[0]}×CD3`;
  return collapsePrefix(tokens) ?? tokens.join("/");
}

/**
 * Render the curated target label for a set of ChEMBL target facts, or null if
 * none resolve. Antibody-drug conjugates (an antigen + a cytotoxic payload such
 * as tubulin/TOP1) render as "<antigen> ADC"; engager bispecifics as
 * "<antigen>×CD3"; sibling kinases collapse (CDK4/6); otherwise tokens join "/".
 */
export function formatTargets(targets: MoaTargetFact[]): string | null {
  const payload: MoaTargetFact[] = [];
  const main: MoaTargetFact[] = [];
  for (const t of targets) {
    (t.gene && PAYLOAD_GENES.has(t.gene.toUpperCase()) ? payload : main).push(t);
  }

  const dedupe = (arr: MoaTargetFact[]) => {
    const toks: string[] = [];
    for (const t of arr) {
      const tok = tokenOf(t);
      if (tok && !toks.includes(tok)) toks.push(tok);
    }
    return toks;
  };

  const mainTokens = dedupe(main);
  // An antigen + a cytotoxic payload ⇒ antibody-drug conjugate.
  if (payload.length > 0 && mainTokens.length > 0) {
    return `${joinTokens(mainTokens)} ADC`;
  }
  return joinTokens(mainTokens.length > 0 ? mainTokens : dedupe(payload));
}
