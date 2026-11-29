import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Import-direction rules for mcp/src (pnpm arch does not cover this package).
 * Layers, inner to outer: domain ← ports ← services ← tools/server ← adapters/main.
 */

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

type Layer = 'domain' | 'ports' | 'services' | 'edge' | 'adapters' | 'main';

/** A path inside `dir`, or the directory itself (`'../adapters'` has no trailing slash). */
const inDir = (file: string, dir: string): boolean => file === dir || file.startsWith(`${dir}/`);

/** Explicit classification: a path in no known layer is 'unknown' and counts as a violation. */
const layerOf = (file: string): Layer | 'unknown' => {
  if (inDir(file, 'domain')) return 'domain';
  if (file === 'ports.ts') return 'ports';
  if (inDir(file, 'services')) return 'services';
  if (inDir(file, 'adapters')) return 'adapters';
  if (file === 'main.ts') return 'main';
  if (inDir(file, 'tools') || file === 'server.ts' || file === 'descriptions.ts') return 'edge';
  return 'unknown';
};

/** Specifiers of `import … from`, `export … from`, `import '…'` and `import('…')`. */
export function specifiers(source: string): string[] {
  const re = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  const out: string[] = [];
  for (const m of source.matchAll(re)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (spec) out.push(spec);
  }
  return out;
}

/** `file` (relative to src) + specifier → the target's layer, or the package it names. */
function target(file: string, spec: string): { layer: Layer | 'unknown' } | { pkg: string } {
  if (!spec.startsWith('.')) return { pkg: spec };
  const resolved = path.posix
    .normalize(path.posix.join(path.posix.dirname(file), spec))
    .replace(/\.js$/, '.ts');
  return { layer: layerOf(resolved) };
}

const ALLOWED: Record<Layer, (t: ReturnType<typeof target>) => boolean> = {
  domain: (t) => ('layer' in t ? t.layer === 'domain' : t.pkg === 'zod'),
  ports: (t) => 'layer' in t && (t.layer === 'domain' || t.layer === 'ports'),
  services: (t) => 'layer' in t && (t.layer === 'domain' || t.layer === 'ports' || t.layer === 'services'),
  edge: (t) => 'pkg' in t || t.layer === 'domain' || t.layer === 'ports' || t.layer === 'services' || t.layer === 'edge',
  adapters: (t) =>
    'layer' in t
      ? t.layer === 'domain' || t.layer === 'ports' || t.layer === 'adapters'
      : t.pkg === 'zod' || t.pkg.startsWith('node:'),
  main: () => true,
};

/** `files`: path relative to src → source text. Returns one line per forbidden import. */
export function findViolations(files: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    const layer = layerOf(file);
    if (layer === 'unknown') {
      out.push(`${file} is in no known layer (classify it in layerOf)`);
      continue;
    }
    for (const spec of specifiers(source)) {
      if (!ALLOWED[layer](target(file, spec))) out.push(`${file} (${layer}) must not import '${spec}'`);
    }
  }
  return out;
}

/** Files (relative to src) with an import that resolves into the adapters layer. */
function adapterImporters(files: Record<string, string>): string[] {
  return Object.entries(files)
    .filter(([file, source]) =>
      specifiers(source).some((spec) => {
        const t = target(file, spec);
        return 'layer' in t && t.layer === 'adapters';
      }),
    )
    .map(([file]) => file);
}

function readTree(dir: string, base = dir): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(files, readTree(full, base));
    else if (name.endsWith('.ts')) files[path.relative(base, full).split(path.sep).join('/')] = readFileSync(full, 'utf8');
  }
  return files;
}

describe('import direction', () => {
  it('src/ respects the layers', () => {
    const files = readTree(SRC);
    expect(Object.keys(files).length).toBeGreaterThan(10);
    expect(findViolations(files)).toEqual([]);
  });

  it('only main.ts imports adapters', () => {
    expect(adapterImporters(readTree(SRC))).toEqual(['main.ts']);
  });

  it('counts `../adapters` and `adapters/index` as adapters', () => {
    expect(
      adapterImporters({
        'main.ts': `import { A } from './adapters';`,
        'tools/t.ts': `import { A } from '../adapters';`,
        'server.ts': `import { A } from './adapters/index.js';`,
        'services/s.ts': `import { A } from '../ports.js';`,
      }),
    ).toEqual(['main.ts', 'tools/t.ts', 'server.ts']);
  });

  it('can fail: catches synthetic violations in every layer', () => {
    const violations = findViolations({
      'domain/a.ts': `import { x } from '../ports.js';\nimport fs from 'node:fs';`,
      'ports.ts': `import { x } from './services/get-findings.js';`,
      'services/s.ts': [
        `import { McpServer } from '@modelcontextprotocol/server';`,
        `import { x } from '../tools/result.js';`,
        `import { y } from '../adapters/http-api.js';`,
        `import path from 'node:path';`,
        `const m = await import('../server.js');`,
      ].join('\n'),
      'tools/t.ts': `import { H } from '../adapters/http-api.js';\nimport { A } from '../adapters';`,
      'server.ts': `import { m } from './main.js';`,
      'adapters/http-api.ts': `import { s } from '../services/deps.js';\nexport { z } from '../tools/define.js';`,
      'misc/helper.ts': `export const x = 1;`,
    });
    expect(violations).toEqual([
      "domain/a.ts (domain) must not import '../ports.js'",
      "domain/a.ts (domain) must not import 'node:fs'",
      "ports.ts (ports) must not import './services/get-findings.js'",
      "services/s.ts (services) must not import '@modelcontextprotocol/server'",
      "services/s.ts (services) must not import '../tools/result.js'",
      "services/s.ts (services) must not import '../adapters/http-api.js'",
      "services/s.ts (services) must not import 'node:path'",
      "services/s.ts (services) must not import '../server.js'",
      "tools/t.ts (edge) must not import '../adapters/http-api.js'",
      "tools/t.ts (edge) must not import '../adapters'",
      "server.ts (edge) must not import './main.js'",
      "adapters/http-api.ts (adapters) must not import '../services/deps.js'",
      "adapters/http-api.ts (adapters) must not import '../tools/define.js'",
      'misc/helper.ts is in no known layer (classify it in layerOf)',
    ]);
  });

  it('allows the legal imports of each layer', () => {
    expect(
      findViolations({
        'domain/a.ts': `import { z } from 'zod';\nimport { b } from './b.js';`,
        'ports.ts': `import type { A } from './domain/a.js';`,
        'services/s.ts': `import { a } from '../domain/a.js';\nimport type { P } from '../ports.js';\nimport { d } from './deps.js';`,
        'tools/t.ts': `import { McpServer } from '@modelcontextprotocol/server';\nimport { s } from '../services/s.js';`,
        'adapters/h.ts': `import { z } from 'zod';\nimport { P } from '../ports.js';\nimport { a } from '../domain/a.js';`,
        'main.ts': `import { H } from './adapters/h.js';`,
      }),
    ).toEqual([]);
  });
});
