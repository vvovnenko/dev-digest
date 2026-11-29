import { z } from 'zod';
import { ARG_DESCRIPTIONS, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { runAgentOnPr } from '../services/run-agent-on-pr.js';
import { defineTool, type ToolDeps } from './define.js';
import { fail, ok } from './result.js';

export const runAgentOnPrTool = (deps: ToolDeps) =>
  defineTool({
    name: 'run_agent_on_pr',
    description: TOOL_DESCRIPTIONS.run_agent_on_pr,
    inputSchema: z.object({
      repo: z.string().describe(ARG_DESCRIPTIONS.repo),
      pr: z.number().int().positive().describe(ARG_DESCRIPTIONS.pr),
      agent: z.string().describe(ARG_DESCRIPTIONS.agent),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args, ctx) => {
      // The only tool that knows about the MCP request context: it turns the abort
      // signal and the client's progressToken into plain options for the service.
      const progressToken = ctx.mcpReq._meta?.progressToken;
      const onProgress =
        progressToken === undefined
          ? undefined
          : (elapsedMs: number, totalMs: number) => {
              void ctx.mcpReq
                .notify({
                  method: 'notifications/progress',
                  params: { progressToken, progress: elapsedMs, total: totalMs },
                })
                .catch(() => undefined);
            };
      try {
        return ok(await runAgentOnPr(deps.services, args, { signal: ctx.mcpReq.signal, onProgress }));
      } catch (err) {
        return fail(err, deps.apiUrl);
      }
    },
  });
