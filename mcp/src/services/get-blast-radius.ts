import { withBlastNote } from '../domain/format.js';
import type { BlastRadiusResult } from '../domain/results.js';
import type { ServiceDeps } from './deps.js';
import { resolvePr } from './resolve-pr.js';

export async function getBlastRadius(
  deps: ServiceDeps,
  args: { repo: string; pr: number },
): Promise<BlastRadiusResult> {
  const { repo, pull } = await resolvePr(deps.api, args.repo, args.pr);
  return withBlastNote(await deps.api.getBlastRadius(pull.id), pull.number, repo.id);
}
