import type { BlastIndexResult, BlastIndexState, BlastPull } from './domain.js';

/** The PR a blast map is asked for, scoped to the workspace; `undefined` when it is not there. */
export interface BlastPullSource {
  changedFiles(workspaceId: string, prId: string): Promise<BlastPull | undefined>;
}

/** The two repo-intel reads a blast map needs (the facade satisfies this structurally). */
export interface BlastIndex {
  getIndexState(repoId: string): Promise<BlastIndexState>;
  getBlastRadius(repoId: string, files: string[]): Promise<BlastIndexResult>;
}

export interface BlastDeps {
  pulls: BlastPullSource;
  index: BlastIndex;
}
