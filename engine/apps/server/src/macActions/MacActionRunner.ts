/**
 * Runs the macOS tools behind Mac actions: `osascript` and `shortcuts`. Arguments are an array
 * handed to the executable, never a shell command line, so nothing an agent supplies is
 * interpreted by a shell.
 */
import { spawn } from "node:child_process";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export const MAC_ACTION_TIMEOUT_MS = 30_000;
export const MAC_ACTION_MAX_OUTPUT_BYTES = 64 * 1024;

export interface MacProcessInput {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly timeoutMs: number;
  readonly maxOutputBytes: number;
}

export interface MacProcessResult {
  readonly stdout: string;
  readonly stderr: string;
  /** Null when the process was killed. */
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  /** Output beyond `maxOutputBytes` was dropped. */
  readonly truncated: boolean;
}

export interface MacProcessSpawnFailure {
  readonly _tag: "MacProcessSpawnFailure";
  readonly message: string;
}

export class MacActionRunner extends Context.Service<
  MacActionRunner,
  {
    readonly run: (
      input: MacProcessInput,
    ) => Effect.Effect<MacProcessResult, MacProcessSpawnFailure>;
  }
>()("t3/macActions/MacActionRunner") {}

/**
 * Kills the child and everything it started. The child leads its own process group (spawned
 * `detached`), so a negative pid reaches `do shell script` children and the like too.
 */
export const killProcessGroup = (child: { readonly pid?: number | undefined; kill: (signal: NodeJS.Signals) => boolean }) => {
  try {
    if (child.pid !== undefined) {
      process.kill(-child.pid, "SIGKILL");
      return;
    }
  } catch {
    // The group is already gone, or could not be signalled: fall back to the child itself.
  }
  try {
    child.kill("SIGKILL");
  } catch {
    // Already exited.
  }
};

const collect = (limit: number) => {
  const chunks: Array<Buffer> = [];
  let size = 0;
  let truncated = false;
  return {
    push: (chunk: Buffer) => {
      const room = limit - size;
      if (room <= 0) {
        truncated = true;
        return;
      }
      const kept = chunk.length > room ? chunk.subarray(0, room) : chunk;
      if (kept.length < chunk.length) truncated = true;
      chunks.push(kept);
      size += kept.length;
    },
    text: () => Buffer.concat(chunks).toString("utf8"),
    truncated: () => truncated,
  };
};

export const layer = Layer.succeed(
  MacActionRunner,
  MacActionRunner.of({
    run: (input) =>
      Effect.callback<MacProcessResult, MacProcessSpawnFailure>((resume) => {
        const out = collect(input.maxOutputBytes);
        const err = collect(input.maxOutputBytes);
        let timedOut = false;
        let settled = false;
        // No shell: the executable receives `args` as-is.
        const child = spawn(input.command, [...input.args], {
          stdio: ["ignore", "pipe", "pipe"],
          shell: false,
          // Its own process group, so a timeout or interrupt can kill the whole tree.
          detached: true,
        });
        const timer = setTimeout(() => {
          timedOut = true;
          killProcessGroup(child);
        }, input.timeoutMs);
        const finish = (result: Effect.Effect<MacProcessResult, MacProcessSpawnFailure>) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resume(result);
        };
        child.stdout.on("data", out.push);
        child.stderr.on("data", err.push);
        child.on("error", (error) =>
          finish(
            Effect.fail({
              _tag: "MacProcessSpawnFailure",
              message: `Could not start ${input.command}: ${error.message}`,
            }),
          ),
        );
        child.on("close", (code) =>
          finish(
            Effect.succeed({
              stdout: out.text(),
              stderr: err.text(),
              exitCode: code,
              timedOut,
              truncated: out.truncated() || err.truncated(),
            }),
          ),
        );
        // Interrupting the call (a denied turn, a stopped thread) must not leave the script running.
        return Effect.sync(() => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            killProcessGroup(child);
          }
        });
      }),
  }),
);
