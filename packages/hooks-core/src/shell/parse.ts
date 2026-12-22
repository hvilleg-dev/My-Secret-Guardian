import type { Node, Parser } from 'web-tree-sitter';
import { getParser } from './loader.js';
import { canonicalPowerShellName, tokenizePowerShell } from './powershell-fallback.js';
import type { ParseOptions, ParseResult, Redirect, ShellCommand, ShellLanguage } from './types.js';
import { basename, nestedScript, runsStdinAsScript, unwrapCommand } from './unwrap.js';

interface Ctx {
  via: string[];
  depth: number;
  pipeline?: number;
  pipelineIndex?: number;
}

interface Value {
  text: string;
  dynamic: boolean;
}

const DYNAMIC_BASH = new Set([
  'simple_expansion',
  'expansion',
  'command_substitution',
  'process_substitution',
  'arithmetic_expansion',
]);

function nonNull(nodes: (Node | null)[]): Node[] {
  return nodes.filter((n): n is Node => n !== null);
}

function unescapeBashWord(text: string): string {
  return text.replace(/\\(.)/gs, '$1');
}

function unescapeDoubleQuoted(text: string): string {
  return text.replace(/\\([\\"$`])/g, '$1');
}

function unescapeAnsiC(text: string): string {
  return text
    .replace(/\\x([0-9a-fA-F]{1,2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\([0-7]{1,3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\(.)/g, '$1');
}

class Collector {
  commands: ShellCommand[] = [];
  functions: string[] = [];
  recursiveFunctions: string[] = [];
  hasErrors = false;
  private pipelineSeq = 0;
  private readonly maxDepth: number;

  constructor(
    private readonly bash: Parser,
    private readonly ps: Parser,
    options: ParseOptions,
  ) {
    this.maxDepth = options.maxDepth ?? 5;
  }

  parse(language: ShellLanguage, script: string, ctx: Ctx): void {
    if (ctx.depth > this.maxDepth) {
      this.hasErrors = true;
      return;
    }
    if (language === 'bash') {
      const tree = this.bash.parse(script);
      if (!tree) return;
      if (tree.rootNode.hasError) this.hasErrors = true;
      this.walkBash(tree.rootNode, ctx);
      tree.delete();
    } else {
      const tree = this.ps.parse(script);
      if (!tree) return;
      if (tree.rootNode.hasError) {
        // The PowerShell grammar trips on some valid input (e.g. `$env:X\path`).
        // Fall back to a quote-aware splitter so nothing is silently skipped.
        this.hasErrors = true;
        tree.delete();
        this.parsePowerShellFallback(script, ctx);
        return;
      }
      this.walkPs(tree.rootNode, ctx);
      tree.delete();
    }
  }

  // ---------------------------------------------------------------- bash

  private bashValue(node: Node): Value {
    switch (node.type) {
      case 'word':
      case 'number':
        return { text: unescapeBashWord(node.text), dynamic: false };
      case 'raw_string':
        return { text: node.text.slice(1, -1), dynamic: false };
      case 'ansi_c_string':
        return { text: unescapeAnsiC(node.text.slice(2, -1)), dynamic: false };
      case 'string':
      case 'translated_string': {
        const named = node.namedChildren.filter((c): c is Node => c !== null);
        if (named.length === 0) {
          const t = node.text;
          return { text: t.slice(t.indexOf('"') + 1, -1), dynamic: false };
        }
        let text = '';
        let dynamic = false;
        for (const c of named) {
          if (c.type === 'string_content') text += unescapeDoubleQuoted(c.text);
          else {
            const v = this.bashValue(c);
            text += v.text;
            dynamic = dynamic || v.dynamic;
          }
        }
        return { text, dynamic };
      }
      case 'concatenation': {
        let text = '';
        let dynamic = false;
        for (const c of node.namedChildren) {
          if (!c) continue;
          const v = this.bashValue(c);
          text += v.text;
          dynamic = dynamic || v.dynamic;
        }
        return { text, dynamic };
      }
      default:
        return { text: node.text, dynamic: DYNAMIC_BASH.has(node.type) || /\$/.test(node.text) };
    }
  }

  private walkBash(node: Node, ctx: Ctx, extraRedirects: Redirect[] = []): void {
    switch (node.type) {
      case 'comment':
      case 'heredoc_content':
        return;
      case 'command':
        this.bashCommand(node, ctx, extraRedirects);
        return;
      case 'redirected_statement': {
        const body = node.childForFieldName('body');
        const redirects = this.bashRedirects(nonNull(node.childrenForFieldName('redirect')), ctx);
        if (body) {
          const before = this.commands.length;
          this.walkBash(body, ctx, [...extraRedirects, ...redirects]);
          // Redirects on a compound statement (`while ...; done < .env`) apply to every command in it.
          if (body.type !== 'command') {
            for (const cmd of this.commands.slice(before)) cmd.redirects.push(...redirects);
          }
        } else if (redirects.length > 0) {
          this.pushCommand([], node.text, redirects, false, ctx, 'bash');
        }
        return;
      }
      case 'pipeline': {
        const id = ++this.pipelineSeq;
        let index = 0;
        for (const child of node.namedChildren) {
          if (!child) continue;
          this.walkBash(child, { ...ctx, pipeline: id, pipelineIndex: index++ }, extraRedirects);
        }
        this.linkPipeline(id, ctx);
        return;
      }
      case 'function_definition': {
        const name = node.childForFieldName('name')?.text;
        const before = this.commands.length;
        for (const child of node.namedChildren) if (child && child.type !== 'word') this.walkBash(child, ctx);
        if (name) {
          this.functions.push(name);
          if (this.commands.slice(before).some((c) => c.name === name)) this.recursiveFunctions.push(name);
        }
        return;
      }
      default:
        for (const child of node.namedChildren) {
          if (child) this.walkBash(child, { via: ctx.via, depth: ctx.depth }, extraRedirects);
        }
    }
  }

  private bashRedirects(nodes: Node[], ctx: Ctx): Redirect[] {
    const out: Redirect[] = [];
    for (const r of nodes) {
      if (r.type === 'file_redirect') {
        const opNode = r.children.find((c) => c !== null && !c.isNamed);
        const dest = r.childForFieldName('destination');
        const v = dest ? this.bashValue(dest) : { text: '', dynamic: false };
        out.push({ op: opNode?.text ?? '>', target: v.text, dynamic: v.dynamic });
        if (dest) this.walkNested(dest, ctx);
      } else if (r.type === 'herestring_redirect') {
        const val = r.namedChildren.find((c) => c !== null);
        const v = val ? this.bashValue(val) : { text: '', dynamic: false };
        out.push({ op: '<<<', target: v.text, dynamic: v.dynamic });
        if (val) this.walkNested(val, ctx);
      } else if (r.type === 'heredoc_redirect') {
        const body = r.namedChildren.find((c) => c?.type === 'heredoc_body');
        out.push({ op: '<<', target: body?.text ?? '', dynamic: false });
        // Unquoted heredocs still run `$(...)` inside their body: look for those, ignore the text.
        if (body) this.walkNested(body, ctx);
        out.push(...this.bashRedirects(nonNull(r.childrenForFieldName('redirect')), ctx));
      }
    }
    return out;
  }

  /** Walks a word-like node only to find commands nested in `$(...)` or `<(...)`. */
  private walkNested(node: Node, ctx: Ctx): void {
    this.walkBash(node, { via: [...ctx.via, '$()'], depth: ctx.depth });
  }

  private bashCommand(node: Node, ctx: Ctx, extraRedirects: Redirect[]): void {
    const argv: string[] = [];
    let dynamic = false;
    const redirectNodes: Node[] = [];
    for (const child of node.namedChildren) {
      if (!child) continue;
      if (child.type === 'variable_assignment') {
        this.walkNested(child, ctx);
        continue;
      }
      if (child.type === 'command_name' || node.childForFieldName('name')?.id === child.id) {
        const inner = child.namedChildren[0] ?? child;
        const v = this.bashValue(inner);
        argv.push(v.text);
        dynamic = dynamic || v.dynamic;
        this.walkNested(child, ctx);
        continue;
      }
      if (child.type.endsWith('_redirect')) {
        redirectNodes.push(child);
        continue;
      }
      if (child.type === 'comment') continue;
      const v = this.bashValue(child);
      argv.push(v.text);
      dynamic = dynamic || v.dynamic;
      this.walkNested(child, ctx);
    }
    const redirects = [...extraRedirects, ...this.bashRedirects(redirectNodes, ctx)];
    this.pushCommand(argv, node.text, redirects, dynamic, ctx, 'bash');
  }

  // ---------------------------------------------------------- PowerShell

  private psValue(node: Node): Value {
    switch (node.type) {
      case 'generic_token':
      case 'command_parameter':
        return { text: node.text.replace(/`(.)/g, '$1'), dynamic: false };
      case 'verbatim_string_characters':
        return { text: node.text.slice(1, -1).replace(/''/g, "'"), dynamic: false };
      case 'expandable_string_literal': {
        const t = node.text;
        return { text: t.slice(1, -1).replace(/`(.)/g, '$1'), dynamic: /\$/.test(t) };
      }
      case 'verbatim_here_string_characters':
      case 'expandable_here_string_literal': {
        const t = node.text.replace(/^@["']\r?\n?/, '').replace(/\r?\n?["']@$/, '');
        return { text: t, dynamic: node.type.startsWith('expandable') && /\$/.test(t) };
      }
      case 'string_literal':
      case 'array_literal_expression':
      case 'unary_expression':
      case 'command_name_expr': {
        const named = node.namedChildren.filter((c): c is Node => c !== null);
        if (named.length === 1 && named[0]) return this.psValue(named[0]);
        return { text: node.text, dynamic: /\$/.test(node.text) };
      }
      case 'variable':
        return { text: node.text, dynamic: true };
      default:
        return { text: node.text, dynamic: /\$/.test(node.text) };
    }
  }

  private walkPs(node: Node, ctx: Ctx): void {
    switch (node.type) {
      case 'comment':
        return;
      case 'pipeline_chain': {
        const id = ++this.pipelineSeq;
        let index = 0;
        for (const child of node.namedChildren) {
          if (!child) continue;
          if (child.type === 'command') this.psCommand(child, { ...ctx, pipeline: id, pipelineIndex: index++ });
          else this.walkPs(child, { via: ctx.via, depth: ctx.depth });
        }
        this.linkPipeline(id, ctx);
        return;
      }
      case 'command':
        this.psCommand(node, ctx);
        return;
      case 'function_statement': {
        const nameNode = node.namedChildren.find((c) => c?.type === 'function_name');
        const before = this.commands.length;
        for (const child of node.namedChildren) if (child) this.walkPs(child, ctx);
        if (nameNode) {
          const name = nameNode.text.toLowerCase();
          this.functions.push(name);
          if (this.commands.slice(before).some((c) => c.name === name)) this.recursiveFunctions.push(name);
        }
        return;
      }
      default:
        for (const child of node.namedChildren) {
          if (child) this.walkPs(child, { via: ctx.via, depth: ctx.depth });
        }
    }
  }

  private psCommand(node: Node, ctx: Ctx): void {
    const argv: string[] = [];
    const redirects: Redirect[] = [];
    let dynamic = false;
    const nameNode = node.childForFieldName('command_name');
    if (nameNode) {
      const v = this.psValue(nameNode);
      argv.push(v.text);
      dynamic = dynamic || v.dynamic;
    }
    const elements = node.childForFieldName('command_elements');
    for (const el of elements?.namedChildren ?? []) {
      if (!el || el.type === 'command_argument_sep') continue;
      if (el.type === 'redirection') {
        const op = el.namedChildren.find((c) => c?.type === 'file_redirection_operator')?.text ?? '>';
        const file = el.namedChildren.find((c) => c?.type === 'redirected_file_name');
        const target = (file?.text ?? '').trim().replace(/^['"]|['"]$/g, '');
        redirects.push({ op: op.trim(), target, dynamic: /\$/.test(target) });
        continue;
      }
      const v = this.psValue(el);
      argv.push(v.text);
      dynamic = dynamic || v.dynamic;
      // Script blocks and `$(...)` inside arguments hold commands of their own.
      this.walkPs(el, { via: [...ctx.via, '{}'], depth: ctx.depth });
    }
    this.pushCommand(argv, node.text, redirects, dynamic, ctx, 'powershell');
  }

  private parsePowerShellFallback(script: string, ctx: Ctx): void {
    for (const segment of tokenizePowerShell(script)) {
      const id = ++this.pipelineSeq;
      segment.commands.forEach((cmd, index) => {
        this.pushCommand(cmd.argv, cmd.raw, cmd.redirects, cmd.dynamic, { ...ctx, pipeline: id, pipelineIndex: index }, 'powershell');
        for (const block of cmd.blocks) this.parse('powershell', block, { via: [...ctx.via, '{}'], depth: ctx.depth + 1 });
      });
      this.linkPipeline(id, ctx);
    }
  }

  // ------------------------------------------------------------- shared

  private pushCommand(
    rawArgv: string[],
    raw: string,
    redirects: Redirect[],
    dynamic: boolean,
    ctx: Ctx,
    language: ShellLanguage,
  ): void {
    const { argv, via } = unwrapCommand(rawArgv);
    const first = argv[0] ?? '';
    let name = basename(first);
    if (language === 'powershell') name = name.toLowerCase();
    const args = argv.slice(1);
    const cmd: ShellCommand = {
      name,
      args,
      argv: rawArgv,
      raw,
      redirects,
      dynamic,
      via: [...ctx.via, ...via],
      language,
    };
    if (language === 'powershell') {
      const canonical = canonicalPowerShellName(name);
      if (canonical !== name) cmd.canonical = canonical;
    }
    if (ctx.pipeline !== undefined) {
      cmd.pipeline = ctx.pipeline;
      cmd.pipelineIndex = ctx.pipelineIndex ?? 0;
    }
    this.commands.push(cmd);

    const nextVia = [...cmd.via];
    // bash -c '...', sh -lc "...", pwsh -Command ..., cmd /c ...
    const nested = nestedScript(name, args);
    if (nested) {
      this.parse(nested.language, nested.script, { via: [...nextVia, nested.via], depth: ctx.depth + 1 });
    }
    // eval / Invoke-Expression run their arguments as code
    if (language === 'bash' && name === 'eval' && args.length > 0) {
      this.parse('bash', args.join(' '), { via: [...nextVia, 'eval'], depth: ctx.depth + 1 });
    }
    if (language === 'powershell' && (cmd.canonical ?? name) === 'invoke-expression' && args.length > 0) {
      const script = args.filter((a) => !/^-command$/i.test(a)).join(' ');
      this.parse('powershell', script, { via: [...nextVia, 'Invoke-Expression'], depth: ctx.depth + 1 });
    }
    // `bash <<EOF ... EOF` and `sh <<< "..."`: the heredoc is a script, not data
    const stdinLang = runsStdinAsScript(name, args);
    if (stdinLang) {
      for (const r of redirects) {
        if (r.op === '<<' || r.op === '<<<') {
          this.parse(stdinLang, r.target, { via: [...nextVia, `${name} <<`], depth: ctx.depth + 1 });
        }
      }
    }
  }

  /** `echo 'rm -rf /' | sh`: what a pipeline feeds into a shell is a script too. */
  private linkPipeline(id: number, ctx: Ctx): void {
    const members = this.commands
      .filter((c) => c.pipeline === id)
      .sort((a, b) => (a.pipelineIndex ?? 0) - (b.pipelineIndex ?? 0));
    for (let i = 1; i < members.length; i++) {
      const cur = members[i];
      const prev = members[i - 1];
      if (!cur || !prev) continue;
      const lang = runsStdinAsScript(cur.name, cur.args);
      if (!lang) continue;
      let script: string | undefined;
      if (prev.name === 'echo' || prev.name === 'write-output') {
        script = prev.args.filter((a) => !/^-[neE]+$/.test(a)).join(' ');
      } else if (prev.name === 'printf' && prev.args.length > 0) {
        script = prev.args.join(' ').replace(/\\n/g, '\n');
      }
      if (script) this.parse(lang, script, { via: [...ctx.via, `| ${cur.name}`], depth: ctx.depth + 1 });
    }
  }
}

/**
 * Parses a command line into every simple command it would run.
 *
 * - Compound commands (`cd x && rm -rf y`, `a; b`, `a | b`, subshells) are split.
 * - `$(...)`, `<(...)`, `bash -c`, `eval`, `pwsh -Command`, `cmd /c` are parsed recursively.
 * - Heredoc and here-string text is treated as data, unless it is fed to a shell.
 * - Wrappers like `sudo`, `env`, `timeout`, `nohup` are peeled off.
 */
export async function parseCommand(
  source: string,
  language: ShellLanguage = 'bash',
  options: ParseOptions = {},
): Promise<ParseResult> {
  const [bash, ps] = await Promise.all([getParser('bash'), getParser('powershell')]);
  try {
    const collector = new Collector(bash, ps, options);
    collector.parse(language, source, { via: [], depth: 0 });
    return {
      language,
      commands: collector.commands,
      hasErrors: collector.hasErrors,
      functions: collector.functions,
      recursiveFunctions: collector.recursiveFunctions,
    };
  } finally {
    bash.delete();
    ps.delete();
  }
}
