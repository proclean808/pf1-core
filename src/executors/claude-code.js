import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * HAND executor adapter: Claude Code CLI as lead builder inside a dedicated git worktree.
 * Runs on the S25 (Termux). Uses the logged-in CLI session — NOT an API key.
 *
 * Status: adapter contract only. Not exercised by CI (no CLI here). Validate on-device:
 *   claude --version && claude -p "echo ok" --output-format json
 */

/** One worktree per task, one branch per task. Never the main checkout. */
export function createWorktree(repoDir, taskId, base = 'main') {
  const dir = join(repoDir, '..', `wt-${taskId}`);
  const branch = `task/${taskId}`;
  if (!existsSync(dir)) execFileSync('git', ['-C', repoDir, 'worktree', 'add', '-b', branch, dir, base], { stdio: 'pipe' });
  return { dir, branch };
}

/** Observed state of a worktree: HEAD, dirty files, and a content hash of tracked files. */
export function observeWorktree(dir) {
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
  return {
    head: git('rev-parse', 'HEAD'),
    status: git('status', '--porcelain'),
    tree: git('write-tree'),
  };
}

/**
 * Run Claude Code headless. Returns the executor's CLAIM only — the kernel never treats this as
 * proof. Environment is scrubbed so no production secrets leak into the child.
 */
export function runClaudeCode({ dir, prompt, timeoutMs = 15 * 60_000, bin = 'claude', allowedTools }) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/(TOKEN|SECRET|KEY|PASSWORD|VERCEL|AWS|GITHUB_PAT)/i.test(k)),
  );
  const args = ['-p', prompt, '--output-format', 'json'];
  if (allowedTools?.length) args.push('--allowedTools', allowedTools.join(','));
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => {
      clearTimeout(timer);
      let parsed = null;
      try { parsed = JSON.parse(out); } catch { /* non-JSON output */ }
      resolve({
        success: code === 0 && !parsed?.is_error,
        summary: parsed?.result?.slice?.(0, 2000) ?? out.slice(0, 2000),
        exitCode: code,
        usage: parsed?.usage ?? null,
        costUsd: typeof parsed?.total_cost_usd === 'number' ? parsed.total_cost_usd : null,
        stderr: err.slice(0, 2000),
      });
    });
  });
}
