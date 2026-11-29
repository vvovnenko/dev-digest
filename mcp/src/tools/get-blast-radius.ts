import { z } from 'zod';
import { ARG_DESCRIPTIONS, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { ToolError, blastRadiusText } from '../domain/errors.js';
import { READ_ONLY, defineTool, type ToolDeps } from './define.js';
import { fail } from './result.js';

// L04 HW: replace with GET /repos/:id/blast-radius once the API exposes repoIntel.getBlastRadius (server/src/modules/repo-intel/service.ts:220)
export const getBlastRadiusTool = (deps: ToolDeps) =>
  defineTool({
    name: 'get_blast_radius',
    description: TOOL_DESCRIPTIONS.get_blast_radius,
    inputSchema: z.object({
      repo: z.string().describe(ARG_DESCRIPTIONS.repo),
      pr: z.number().int().positive().describe(ARG_DESCRIPTIONS.pr),
    }),
    annotations: READ_ONLY,
    handler: async () => fail(new ToolError(blastRadiusText()), deps.apiUrl),
  });
