import { McpServer } from '@modelcontextprotocol/server';
import { INSTRUCTIONS } from './descriptions.js';
import type { ServiceDeps } from './services/deps.js';
import { getBlastRadiusTool } from './tools/get-blast-radius.js';
import { getConventionsTool } from './tools/get-conventions.js';
import { getFindingsTool } from './tools/get-findings.js';
import { listAgentsTool } from './tools/list-agents.js';
import { runAgentOnPrTool } from './tools/run-agent-on-pr.js';

export interface ServerDeps {
  services: ServiceDeps;
  apiUrl: string;
}

/** A fresh server per call: no state between calls (serveStdio may call the factory repeatedly). */
export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer({ name: 'devdigest', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  // Registration order is the order clients see in tools/list.
  const tools = [
    listAgentsTool(deps),
    runAgentOnPrTool(deps),
    getFindingsTool(deps),
    getConventionsTool(deps),
    getBlastRadiusTool(deps),
  ];
  for (const tool of tools) tool.register(server);
  return server;
}
