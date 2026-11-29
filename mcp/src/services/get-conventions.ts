import { formatConventions } from '../domain/format.js';
import { resolveRepo } from '../domain/resolve.js';
import type { ConventionsResult } from '../domain/results.js';
import type { ServiceDeps } from './deps.js';

export async function getConventions(deps: ServiceDeps, args: { repo: string }): Promise<ConventionsResult> {
  const repo = resolveRepo(await deps.api.listRepos(), args.repo);
  return formatConventions(await deps.api.getConventions(repo.id), repo);
}
