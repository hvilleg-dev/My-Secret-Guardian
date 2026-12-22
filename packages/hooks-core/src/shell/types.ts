/** Shell dialects the core can parse. */
export type ShellLanguage = 'bash' | 'powershell';

/** A redirection attached to a command, e.g. `< .env` or `> /dev/sda`. */
export interface Redirect {
  /** Operator as written: `<`, `>`, `>>`, `&>`, `<<<`, ... */
  op: string;
  /** Target word, unquoted. For here-strings this is the string itself. */
  target: string;
  /** True when the target contains a variable or command substitution. */
  dynamic: boolean;
}

/**
 * One simple command found anywhere in a command line: at top level, inside
 * `&&`/`||` lists, pipelines, subshells, `$(...)`, `<(...)`, `bash -c '...'`,
 * `eval`, or a script fed to a shell through a heredoc.
 */
export interface ShellCommand {
  /** Command name after unwrapping (`sudo`, `env`, `timeout`...): basename, lowercased for PowerShell. */
  name: string;
  /** For PowerShell aliases (`rm`, `gc`, `iex`...): the cmdlet they stand for, lowercased. */
  canonical?: string;
  /** Arguments after the command name, unquoted. */
  args: string[];
  /** Original argv before unwrapping, unquoted. */
  argv: string[];
  /** Source text of the command node. */
  raw: string;
  /** Redirections that apply to this command. */
  redirects: Redirect[];
  /** True when the name or any argument contains `$VAR`, `$(...)` or similar. */
  dynamic: boolean;
  /** Wrappers and nesting layers that were peeled off, outermost first (e.g. `sudo`, `bash -c`). */
  via: string[];
  /** Pipeline group id; commands that share it are connected with `|`. */
  pipeline?: number;
  /** Position inside its pipeline, starting at 0. */
  pipelineIndex?: number;
  /** Which dialect produced this command. */
  language: ShellLanguage;
}

export interface ParseResult {
  language: ShellLanguage;
  commands: ShellCommand[];
  /** True when tree-sitter reported a syntax error somewhere in the input. */
  hasErrors: boolean;
  /** Function names defined in the script (useful to spot fork bombs). */
  functions: string[];
  /** Functions that call themselves, like the `:(){ :|:& };:` fork bomb. */
  recursiveFunctions: string[];
}

export interface ParseOptions {
  /** Maximum nesting for `bash -c`, `eval`, `pwsh -Command`... Default 5. */
  maxDepth?: number;
}
