import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrBlastRadius } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { BlastService } from './service.js';

/**
 * Blast radius (PR Overview card, MCP `get_blast_radius`).
 *   GET /pulls/:id/blast   → the PR's changed symbols, their callers, endpoints and crons, read once
 *                            from the repo-intel facade; `degraded` + `reason` say when the index is incomplete
 * Read-only: no model and no GitHub call.
 */
export default async function blastRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new BlastService({ pulls: container.blastPulls, index: container.repoIntel });

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: PrBlastRadius } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.forPull(workspaceId, req.params.id);
    },
  );
}
