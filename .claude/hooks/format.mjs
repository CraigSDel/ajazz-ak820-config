/**
 * Claude Code PostToolUse hook: formats a file under src/ after an Edit or Write.
 * Biome cannot format a line range, but src/ is kept formatted (scripts/check.sh
 * checks it), so only the changed lines move.
 */
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { text } from "node:stream/consumers";

/** Exit code 2 passes stderr to Claude, so that it can fix a syntax error. */
const EXIT_CODE_FOR_CLAUDE = 2;
const PROJECT = realpathSync(resolve(import.meta.dirname, "../.."));
const BIOME = join(PROJECT, "node_modules", ".bin", "biome");

const filePath = JSON.parse(await text(process.stdin)).tool_input?.file_path;
if (filePath && existsSync(filePath)) {
  const path = realpathSync(filePath);
  if (path.startsWith(join(PROJECT, "src") + sep)) format(relative(PROJECT, path));
}

function format(path) {
  if (!existsSync(BIOME)) {
    reportMissing(path);
    return;
  }
  const result = spawnSync(
    BIOME,
    ["format", "--write", "--files-ignore-unknown=true", "--no-errors-on-unmatched", path],
    { cwd: PROJECT, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(`Formatting ${path} failed:\n${result.stderr || result.stdout}`);
    process.exit(EXIT_CODE_FOR_CLAUDE);
  }
}

function reportMissing(path) {
  const message = `${path} was not formatted: Biome is not installed. To install it: npm ci`;
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message },
      systemMessage: message,
    }),
  );
}
