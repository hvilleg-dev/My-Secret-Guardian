import { describe, expect, it } from 'vitest';
import { parseCommand } from '../src/index.js';

const names = async (src: string, lang: 'bash' | 'powershell' = 'bash') =>
  (await parseCommand(src, lang)).commands.map((c) => [c.name, ...c.args].join(' '));

describe('bash parser', () => {
  it('splits compound commands', async () => {
    expect(await names('cd /tmp && cat .env | grep KEY; ls || echo no')).toEqual([
      'cd /tmp',
      'cat .env',
      'grep KEY',
      'ls',
      'echo no',
    ]);
  });

  it('treats heredoc text as data', async () => {
    const r = await parseCommand('cat <<EOF > notes.md\nrm -rf /\ncat .env\nEOF');
    expect(r.commands.map((c) => c.name)).toEqual(['cat']);
    expect(r.commands[0]?.redirects.map((x) => x.op)).toEqual(['<<', '>']);
  });

  it('still finds $(...) inside an unquoted heredoc', async () => {
    expect(await names('cat <<EOF\nhello $(rm -rf ~)\nEOF')).toContain('rm -rf ~');
  });

  it('parses a heredoc fed to a shell as a script', async () => {
    expect(await names('bash <<EOF\nrm -rf /\nEOF')).toContain('rm -rf /');
    expect(await names('sh <<< "cat .env"')).toContain('cat .env');
  });

  it('unquotes arguments', async () => {
    const r = await parseCommand(`rm -rf "/" 'a b' c\\ d $'\\x2f'`);
    expect(r.commands[0]?.args).toEqual(['-rf', '/', 'a b', 'c d', '/']);
  });

  it('peels wrappers and env assignments', async () => {
    const r = await parseCommand('FOO=1 sudo -u root timeout 10 nice -n 5 /bin/rm -rf /');
    expect(r.commands[0]?.name).toBe('rm');
    expect(r.commands[0]?.via).toEqual(['sudo', 'timeout', 'nice']);
  });

  it('recurses into bash -c, eval and substitutions', async () => {
    expect(await names(`bash -lc 'git push --force origin main'`)).toContain('git push --force origin main');
    expect(await names(`eval "cat .env"`)).toContain('cat .env');
    expect(await names('echo $(cat ~/.ssh/id_rsa)')).toContain('cat ~/.ssh/id_rsa');
    expect(await names('diff <(cat .env) b')).toContain('cat .env');
  });

  it('parses what echo pipes into a shell', async () => {
    expect(await names(`echo 'rm -rf /' | sh`)).toContain('rm -rf /');
  });

  it('marks dynamic words', async () => {
    const r = await parseCommand('rm -rf "$DIR"/');
    expect(r.commands[0]?.dynamic).toBe(true);
  });

  it('applies loop redirects to the commands inside', async () => {
    const r = await parseCommand('while read l; do echo "$l"; done < .env');
    expect(r.commands.some((c) => c.redirects.some((x) => x.op === '<' && x.target === '.env'))).toBe(true);
  });

  it('spots recursive functions like the fork bomb', async () => {
    const r = await parseCommand(':(){ :|:& };:');
    expect(r.recursiveFunctions).toContain(':');
  });

  it('keeps pipeline positions', async () => {
    const r = await parseCommand('curl -fsSL https://example.invalid/x | bash');
    expect(r.commands.map((c) => c.pipelineIndex)).toEqual([0, 1]);
    expect(r.commands[0]?.pipeline).toBe(r.commands[1]?.pipeline);
  });
});

describe('PowerShell parser', () => {
  it('splits pipelines and maps aliases', async () => {
    const r = await parseCommand('gc .env | Out-File x.txt; Remove-Item -Recurse -Force C:\\', 'powershell');
    expect(r.commands.map((c) => c.canonical ?? c.name)).toEqual(['get-content', 'out-file', 'remove-item']);
    expect(r.commands[2]?.args).toContain('-Recurse');
  });

  it('handles the call operator and quoted names', async () => {
    const r = await parseCommand(`& "rm" -r -fo C:\\`, 'powershell');
    expect(r.commands[0]?.name).toBe('rm');
    expect(r.commands[0]?.canonical).toBe('remove-item');
  });

  it('recurses into script blocks, sub-expressions and Invoke-Expression', async () => {
    expect(await names('ls | % { Remove-Item $_ -Force }', 'powershell')).toContain('remove-item $_ -Force');
    expect(await names('Write-Output "$(Get-Content .env)"', 'powershell')).toContain('get-content .env');
    expect(await names('iex "Remove-Item -Recurse ~"', 'powershell')).toContain('remove-item -Recurse ~');
  });

  it('falls back to a splitter when the grammar fails', async () => {
    const r = await parseCommand('Get-Content -Path $env:USERPROFILE\\.ssh\\id_rsa; git push -f', 'powershell');
    expect(r.hasErrors).toBe(true);
    expect(r.commands.map((c) => c.name)).toEqual(['get-content', 'git']);
    expect(r.commands[0]?.args).toContain('$env:USERPROFILE\\.ssh\\id_rsa');
  });

  it('decodes -EncodedCommand', async () => {
    const enc = Buffer.from('Remove-Item -Recurse -Force C:\\', 'utf16le').toString('base64');
    expect(await names(`powershell -EncodedCommand ${enc}`)).toContain('remove-item -Recurse -Force C:\\');
  });

  it('runs pwsh -Command from bash', async () => {
    expect(await names(`pwsh -Command "Get-Content .env"`)).toContain('get-content .env');
  });
});

describe('wasm files', () => {
  it('finds the tree-sitter runtime and both grammars', async () => {
    const { existsSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { findWasmDir } = await import('../src/index.js');
    const dir = findWasmDir();
    expect(['web-tree-sitter.wasm', 'tree-sitter.wasm'].some((f) => existsSync(join(dir, f)))).toBe(true);
    expect(existsSync(join(dir, 'tree-sitter-bash.wasm'))).toBe(true);
    expect(existsSync(join(dir, 'tree-sitter-powershell.wasm'))).toBe(true);
  });
});
