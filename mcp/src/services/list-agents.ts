import { formatAgents } from '../domain/format.js';
import type { ListAgentsResult } from '../domain/results.js';
import type { ServiceDeps } from './deps.js';

export async function listAgents(deps: ServiceDeps): Promise<ListAgentsResult> {
  return formatAgents(await deps.api.listAgents());
}
