import { z } from 'zod';
import { ARG_DESCRIPTIONS, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { getConventions } from '../services/get-conventions.js';
import { READ_ONLY, defineTool, type ToolDeps } from './define.js';
import { fail, ok } from './result.js';

export const getConventionsTool = (deps: ToolDeps) =>
  defineTool({
    name: 'get_conventions',
    description: TOOL_DESCRIPTIONS.get_conventions,
    inputSchema: z.object({ repo: z.string().describe(ARG_DESCRIPTIONS.repo) }),
    annotations: READ_ONLY,
    handler: async (args) => {
      try {
        return ok(await getConventions(deps.services, args));
      } catch (err) {
        return fail(err, deps.apiUrl);
      }
    },
  });
