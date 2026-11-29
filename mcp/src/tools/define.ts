import type {
  CallToolResult,
  McpServer,
  ServerContext,
  StandardSchemaWithJSON,
  ToolAnnotations,
} from '@modelcontextprotocol/server';
import type { z } from 'zod';
import type { ServiceDeps } from '../services/deps.js';

/** What every tool needs: the scenario deps and the API URL (for error texts). */
export interface ToolDeps {
  services: ServiceDeps;
  apiUrl: string;
}

/** A tool, ready to be registered. `register` keeps the handler's argument type tied to its schema. */
export interface ToolDefinition {
  name: string;
  description: string;
  annotations: ToolAnnotations;
  register(server: McpServer): void;
}

export function defineTool<S extends z.ZodObject>(def: {
  name: string;
  description: string;
  inputSchema: S;
  annotations: ToolAnnotations;
  handler: (args: z.infer<S>, ctx: ServerContext) => Promise<CallToolResult>;
}): ToolDefinition {
  return {
    name: def.name,
    description: def.description,
    annotations: def.annotations,
    register: (server) => {
      // The SDK validates `args` against inputSchema before calling; parsing again
      // gives the handler its inferred type without a cast.
      server.registerTool<StandardSchemaWithJSON, StandardSchemaWithJSON>(
        def.name,
        { description: def.description, inputSchema: def.inputSchema, annotations: def.annotations },
        (args: unknown, ctx: ServerContext) => def.handler(def.inputSchema.parse(args), ctx),
      );
    },
  };
}

/** Annotations of the read-only tools (local API, nothing written). */
export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
