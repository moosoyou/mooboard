import type { TrialSnapshot } from "./trialSnapshot";
import type { MaterialChange } from "./trialDiff";

/**
 * Storage-agnostic persistence boundary for the trial change-detector. The pure
 * core (`diffTrial`) and the surfacing UI (feed/badge) depend ONLY on this
 * interface — never on a concrete impl — so the IndexedDB store used today can be
 * swapped for a server-backed store later with no change to either.
 */
export interface SnapshotStore {
  getSnapshot(nctId: string): Promise<TrialSnapshot | null>;
  putSnapshot(s: TrialSnapshot): Promise<void>;
  appendChanges(c: MaterialChange[]): Promise<void>;
  listChanges(filter: {
    nctIds?: string[];
    since?: string;
    /** Keep only these severities (e.g. ["high","medium"]); omit for all. */
    severities?: MaterialChange["severity"][];
    /** Cap the returned rows (newest-first); omit for unbounded. */
    limit?: number;
  }): Promise<MaterialChange[]>;
}
