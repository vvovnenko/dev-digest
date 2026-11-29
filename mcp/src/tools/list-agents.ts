import { z } from 'zod';
import { TOOL_DESCRIPTIONS } from '../descriptions.js';
import { listAgents } from '../services/list-agents.js';
import { READ_ONLY, defineTool, type ToolDeps } from './define.js';
import { fail, ok } from './result.js';

export const listAgentsTool = (deps: ToolDeps) =>
  defineTool({
    name: 'list_agents',
    description: TOOL_DESCRIPTIONS.list_agents,
    inputSchema: z.object({}),
    annotations: READ_ONLY,
    handler: async () => {
      try {
        return ok(await listAgents(deps.services));
      } catch (err) {
        return fail(err, deps.apiUrl);
      }
    },
  });
