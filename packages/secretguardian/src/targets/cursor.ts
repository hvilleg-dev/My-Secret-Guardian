import { join } from 'node:path';
import { arr, hookInstalled, managedBlock, managedLines, obj, projectPatterns, readJson, readText, stringify, syncFlatHooks } from './shared.js';
import type { PlannedFile, Target } from './types.js';

/**
 * Cursor: a managed block in `.cursorignore` (agent, Tab and @-mentions) plus
 * `beforeShellExecution` and `beforeReadFile` hooks in `.cursor/hooks.json` (version 1).
 * `.cursorignore` does not cover the terminal, which is why the hook matters.
 */
export const cursorTarget: Target = {
  id: 'cursor',
  displayName: 'Cursor',
  compile(ctx) {
    const files: PlannedFile[] = [];
    if (ctx.scope === 'project') {
      const ignore = join(ctx.base, '.cursorignore');
      files.push({ path: ignore, content: managedBlock(readText(ignore), projectPatterns(ctx.patterns)), agent: 'cursor', what: '.cursorignore block' });
    }
    const path = join(ctx.base, '.cursor', 'hooks.json');
    const cfg = readJson(path);
    if (cfg.version === undefined) cfg.version = 1;
    const hooks = obj(cfg, 'hooks');
    syncFlatHooks(arr(hooks, 'beforeShellExecution'), { command: ctx.hookCommand('cursor'), timeout: 30 });
    syncFlatHooks(arr(hooks, 'beforeReadFile'), { command: ctx.hookCommand('cursor'), timeout: 30 });
    files.push({ path, content: stringify(cfg), agent: 'cursor', what: 'beforeShellExecution + beforeReadFile hooks' });
    return { files, notes: [] };
  },
  layers(ctx) {
    const lines = managedLines(readText(join(ctx.root, '.cursorignore')));
    return {
      hook: hookInstalled([join(ctx.root, '.cursor', 'hooks.json'), join(ctx.home, '.cursor', 'hooks.json')], 'cursor'),
      nativePatterns: ctx.patterns.filter((p) => lines.includes(p)),
    };
  },
};
