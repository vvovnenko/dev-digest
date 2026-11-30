import { z } from 'zod';
import { ARG_DESCRIPTIONS, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { getBlastRadius } from '../services/get-blast-radius.js';
import { READ_ONLY, defineTool, type ToolDeps } from './define.js';
import { fail, ok } from './result.js';

export const getBlastRadiusTool = (deps: ToolDeps) =>
  defineTool({
    name: 'get_blast_radius',
    description: TOOL_DESCRIPTIONS.get_blast_radius,
    inputSchema: z.object({
      repo: z.string().describe(ARG_DESCRIPTIONS.repo),
      pr: z.number().int().positive().describe(ARG_DESCRIPTIONS.pr),
    }),
    annotations: READ_ONLY,
    handler: async (args) => {
      try {
        return ok(await getBlastRadius(deps.services, args));
      } catch (err) {
        return fail(err, deps.apiUrl);
      }
    },
  });
