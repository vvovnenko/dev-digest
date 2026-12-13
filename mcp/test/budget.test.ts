import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { createServer } from '../src/server.js';
import { FakeApi, makeDeps } from './helpers/fake-api.js';

/** Token budget: what the model pays for at session start (instructions + tool listing). */
async function listing() {
  const server = createServer({ services: makeDeps(new FakeApi()), apiUrl: 'http://localhost:3001' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'budget', version: '0' });
  await server.connect(serverSide);
  await client.connect(clientSide);
  const { tools } = await client.listTools();
  const instructions = client.getInstructions();
  await client.close();
  await server.close();
  return { tools, instructions };
}

describe('token budget', () => {
  it('instructions stay within 400 characters', async () => {
    const { instructions } = await listing();
    expect(instructions).toBeDefined();
    expect(instructions?.length).toBeLessThanOrEqual(400);
  });

  it('every tool description is at most 300 characters', async () => {
    const { tools } = await listing();
    for (const t of tools) {
      expect(t.description?.length ?? 0, t.name).toBeGreaterThan(0);
      expect(t.description?.length ?? 0, t.name).toBeLessThanOrEqual(300);
    }
  });

  it('get_blast_radius is a real tool: described within 300 characters, no STUB prefix', async () => {
    const { tools } = await listing();
    const description = tools.find((t) => t.name === 'get_blast_radius')?.description ?? '';
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(300);
    expect(description).not.toMatch(/^STUB/);
  });

  it('input schemas are flat: object root, primitive properties, short descriptions, safe names', async () => {
    const { tools } = await listing();
    for (const t of tools) {
      const schema = t.inputSchema as {
        type?: string;
        anyOf?: unknown;
        oneOf?: unknown;
        allOf?: unknown;
        properties?: Record<string, { type?: string; enum?: unknown[]; description?: string }>;
      };
      expect(schema.type, t.name).toBe('object');
      expect(schema.anyOf ?? schema.oneOf ?? schema.allOf, t.name).toBeUndefined();
      for (const [name, prop] of Object.entries(schema.properties ?? {})) {
        expect(name, `${t.name}.${name}`).toMatch(/^[A-Za-z0-9_.-]{1,64}$/);
        expect(['string', 'integer', 'boolean'], `${t.name}.${name}`).toContain(prop.type);
        expect(prop.description?.length ?? 0, `${t.name}.${name}`).toBeGreaterThan(0);
        expect(prop.description?.length ?? 0, `${t.name}.${name}`).toBeLessThanOrEqual(80);
      }
    }
  });
});
