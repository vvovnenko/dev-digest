import { z } from 'zod';
import { SEVERITIES } from '../domain/api-types.js';
import { ARG_DESCRIPTIONS, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { getFindings } from '../services/get-findings.js';
import { READ_ONLY, defineTool, type ToolDeps } from './define.js';
import { fail, ok } from './result.js';

export const getFindingsTool = (deps: ToolDeps) =>
  defineTool({
    name: 'get_findings',
    description: TOOL_DESCRIPTIONS.get_findings,
    inputSchema: z.object({
      repo: z.string().describe(ARG_DESCRIPTIONS.repo),
      pr: z.number().int().positive().describe(ARG_DESCRIPTIONS.pr),
      run_id: z.string().optional().describe(ARG_DESCRIPTIONS.run_id),
      min_severity: z.enum(SEVERITIES).optional().describe(ARG_DESCRIPTIONS.min_severity),
      detail: z.boolean().optional().describe(ARG_DESCRIPTIONS.detail),
    }),
    annotations: READ_ONLY,
    handler: async (args) => {
      try {
        return ok(
          await getFindings(deps.services, {
            repo: args.repo,
            pr: args.pr,
            run_id: args.run_id,
            min_severity: args.min_severity ?? 'SUGGESTION',
            detail: args.detail ?? false,
          }),
        );
      } catch (err) {
        return fail(err, deps.apiUrl);
      }
    },
  });
