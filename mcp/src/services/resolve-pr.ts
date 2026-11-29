import type { ImportedPull, Repo } from '../domain/api-types.js';
import { resolvePull, resolveRepo } from '../domain/resolve.js';
import type { DevDigestApi } from '../ports.js';

/** `repo` ("owner/name") + `pr` number → the repo and the imported PR. */
export async function resolvePr(
  api: DevDigestApi,
  repoInput: string,
  pr: number,
): Promise<{ repo: Repo; pull: ImportedPull }> {
  const repo = resolveRepo(await api.listRepos(), repoInput);
  const pull = resolvePull(await api.listPulls(repo.id), pr, repo.full_name);
  return { repo, pull };
}
