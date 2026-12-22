import type { Redirect } from './types.js';

/** Common PowerShell aliases -> cmdlet, lowercased. Native tools keep their own name too. */
const ALIASES: Record<string, string> = {
  gc: 'get-content',
  cat: 'get-content',
  type: 'get-content',
  rm: 'remove-item',
  del: 'remove-item',
  erase: 'remove-item',
  rd: 'remove-item',
  rmdir: 'remove-item',
  ri: 'remove-item',
  iex: 'invoke-expression',
  ls: 'get-childitem',
  dir: 'get-childitem',
  gci: 'get-childitem',
  cp: 'copy-item',
  copy: 'copy-item',
  cpi: 'copy-item',
  mv: 'move-item',
  move: 'move-item',
  mi: 'move-item',
  sls: 'select-string',
  '%': 'foreach-object',
  foreach: 'foreach-object',
  '?': 'where-object',
  where: 'where-object',
  saps: 'start-process',
  start: 'start-process',
  iwr: 'invoke-webrequest',
  irm: 'invoke-restmethod',
  echo: 'write-output',
  write: 'write-output',
  sc: 'set-content',
  ac: 'add-content',
  clc: 'clear-content',
  icm: 'invoke-command',
};

export function canonicalPowerShellName(name: string): string {
  const lower = name.toLowerCase().replace(/\.exe$/, '');
  return ALIASES[lower] ?? lower;
}

export interface FallbackCommand {
  argv: string[];
  raw: string;
  redirects: Redirect[];
  dynamic: boolean;
  /** Text of `{ ... }` script blocks and `$( ... )` sub-expressions, to parse again. */
  blocks: string[];
}

export interface FallbackPipeline {
  commands: FallbackCommand[];
}

/**
 * A small quote-aware splitter for PowerShell, used only when tree-sitter reports an
 * error. It splits on `;`, newlines, `&&`, `||` and `|`, keeps quotes and braces intact,
 * and returns blocks so their commands are checked as well.
 */
export function tokenizePowerShell(script: string): FallbackPipeline[] {
  const pipelines: FallbackPipeline[] = [];
  let current: FallbackPipeline = { commands: [] };
  let words: string[] = [];
  let word = '';
  let wordHasContent = false;
  let dynamic = false;
  let raw = '';
  let blocks: string[] = [];
  let i = 0;

  const endWord = () => {
    if (wordHasContent) words.push(word);
    word = '';
    wordHasContent = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) {
      const redirects: Redirect[] = [];
      const argv: string[] = [];
      for (let k = 0; k < words.length; k++) {
        const w = words[k] ?? '';
        const m = /^(\d?>>?|<)(.*)$/.exec(w);
        if (m && m[1]) {
          const target = m[2] || words[++k] || '';
          redirects.push({ op: m[1], target, dynamic: target.includes('$') });
        } else argv.push(w);
      }
      // `& "tool" args` and `. script.ps1`: the operator is not the command
      if ((argv[0] === '&' || argv[0] === '.') && argv.length > 1) argv.shift();
      current.commands.push({ argv, raw: raw.trim(), redirects, dynamic, blocks });
    }
    words = [];
    raw = '';
    dynamic = false;
    blocks = [];
  };
  const endPipeline = () => {
    endCommand();
    if (current.commands.length > 0) pipelines.push(current);
    current = { commands: [] };
  };

  const readBalanced = (open: string, close: string): string => {
    // i points at `open`
    let depth = 0;
    const start = i;
    let quote: string | undefined;
    for (; i < script.length; i++) {
      const c = script[i];
      if (quote) {
        if (c === quote) quote = undefined;
        continue;
      }
      if (c === "'" || c === '"') quote = c;
      else if (c === open) depth++;
      else if (c === close) {
        depth--;
        if (depth === 0) {
          i++;
          break;
        }
      }
    }
    return script.slice(start, i);
  };

  while (i < script.length) {
    const c = script[i] ?? '';
    const next = script[i + 1] ?? '';
    if (c === '#') {
      while (i < script.length && script[i] !== '\n') i++;
      continue;
    }
    if (c === ';' || c === '\n' || c === '\r') {
      endPipeline();
      i++;
      continue;
    }
    if ((c === '&' && next === '&') || (c === '|' && next === '|')) {
      endPipeline();
      i += 2;
      continue;
    }
    if (c === '|') {
      endCommand();
      i++;
      continue;
    }
    if (c === ' ' || c === '\t') {
      endWord();
      raw += c;
      i++;
      continue;
    }
    if (c === "'") {
      const end = script.indexOf("'", i + 1);
      const stop = end < 0 ? script.length : end;
      word += script.slice(i + 1, stop);
      wordHasContent = true;
      raw += script.slice(i, stop + 1);
      i = stop + 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let text = '';
      while (j < script.length && script[j] !== '"') {
        if (script[j] === '`' && j + 1 < script.length) {
          text += script[j + 1];
          j += 2;
          continue;
        }
        text += script[j];
        j++;
      }
      if (text.includes('$')) dynamic = true;
      const sub = /\$\(([^)]*)\)/g;
      for (let m = sub.exec(text); m; m = sub.exec(text)) if (m[1]) blocks.push(m[1]);
      word += text;
      wordHasContent = true;
      raw += script.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === '{') {
      const block = readBalanced('{', '}');
      blocks.push(block.slice(1, -1));
      word += block;
      wordHasContent = true;
      raw += block;
      continue;
    }
    if (c === '$' && next === '(') {
      i++;
      const block = readBalanced('(', ')');
      blocks.push(block.slice(1, -1));
      word += `$${block}`;
      wordHasContent = true;
      dynamic = true;
      raw += `$${block}`;
      continue;
    }
    if (c === '`' && i + 1 < script.length) {
      word += next;
      wordHasContent = true;
      raw += c + next;
      i += 2;
      continue;
    }
    if (c === '$') dynamic = true;
    word += c;
    wordHasContent = true;
    raw += c;
    i++;
  }
  endPipeline();
  return pipelines;
}
