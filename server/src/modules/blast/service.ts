import type { PrBlastRadius } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { noPrFilesBlast, toBlastRadius } from './domain.js';
import type { BlastDeps } from './ports.js';

export class BlastService {
  constructor(private deps: BlastDeps) {}

  /** load the PR (404) → no files: answer at once → read the index once → map. */
  async forPull(workspaceId: string, prId: string): Promise<PrBlastRadius> {
    const pull = await this.deps.pulls.changedFiles(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    if (pull.files.length === 0) return noPrFilesBlast(pull);

    const [state, result] = await Promise.all([
      this.deps.index.getIndexState(pull.repoId),
      this.deps.index.getBlastRadius(pull.repoId, pull.files),
    ]);
    return toBlastRadius({ pull, state, result });
  }
}
