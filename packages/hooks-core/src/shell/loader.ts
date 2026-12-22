import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Language, Parser } from 'web-tree-sitter';
import type { ShellLanguage } from './types.js';

const GRAMMAR_FILES: Record<ShellLanguage, string> = {
  bash: 'tree-sitter-bash.wasm',
  powershell: 'tree-sitter-powershell.wasm',
};

let wasmDirOverride: string | undefined;
let initPromise: Promise<void> | undefined;
const languages = new Map<ShellLanguage, Promise<Language>>();

/** Point the loader at a folder that holds the .wasm files (used by single-file bundles). */
export function setWasmDir(dir: string): void {
  wasmDirOverride = dir;
}

function moduleDir(): string {
  try {
    return dirname(fileURLToPath(import.meta.url));
  } catch {
    return process.cwd();
  }
}

/** Finds the folder with the .wasm files: override, env var, then paths near this module. */
export function findWasmDir(): string {
  const here = moduleDir();
  const candidates = [
    wasmDirOverride,
    process.env.SECRETGUARDIAN_WASM_DIR,
    join(here, 'wasm'),
    join(here, '..', 'wasm'),
    join(here, '..', '..', 'wasm'),
  ].filter((d): d is string => typeof d === 'string' && d.length > 0);
  for (const dir of candidates) {
    if (existsSync(join(dir, 'tree-sitter-bash.wasm'))) return dir;
  }
  throw new Error(
    `secretguardian-hooks-core: grammar .wasm files not found (looked in ${candidates.join(', ')}). ` +
      'Run "npm run wasm -w secretguardian-hooks-core" or set SECRETGUARDIAN_WASM_DIR.',
  );
}

async function init(): Promise<void> {
  if (!initPromise) {
    const dir = findWasmDir();
    // The runtime is web-tree-sitter.wasm since web-tree-sitter 0.27 (tree-sitter.wasm before)
    const runtime = ['web-tree-sitter.wasm', 'tree-sitter.wasm'].map((f) => join(dir, f)).find((p) => existsSync(p));
    initPromise = Parser.init(runtime ? { locateFile: () => runtime } : undefined);
  }
  return initPromise;
}

/** Returns a fresh parser for the given dialect. Grammars are loaded once and cached. */
export async function getParser(language: ShellLanguage): Promise<Parser> {
  await init();
  let lang = languages.get(language);
  if (!lang) {
    lang = Language.load(join(findWasmDir(), GRAMMAR_FILES[language]));
    languages.set(language, lang);
  }
  const parser = new Parser();
  parser.setLanguage(await lang);
  return parser;
}
