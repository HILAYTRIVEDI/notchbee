import { describe, expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { MAC_ACTION_MAX_OUTPUT_BYTES, MacActionRunner, layer } from "./MacActionRunner.ts";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const run = (script: string, timeoutMs: number) =>
  Effect.gen(function* () {
    const runner = yield* MacActionRunner;
    return yield* runner.run({
      command: "/bin/sh",
      args: ["-c", script],
      timeoutMs,
      maxOutputBytes: MAC_ACTION_MAX_OUTPUT_BYTES,
    });
  }).pipe(Effect.provide(layer));

// The shell starts a long sleep in the background and prints its pid, as `do shell script` would.
const SCRIPT = "sleep 60 & echo $!; wait";

const until = async (condition: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!condition() && Date.now() < end) await Bun.sleep(25);
};

describe("MacActionRunner process groups", () => {
  test("a timeout kills the children too", async () => {
    const result = await Effect.runPromise(run(SCRIPT, 400));
    expect(result.timedOut).toBe(true);
    const pid = Number(result.stdout.trim());
    expect(pid).toBeGreaterThan(1);
    await until(() => !alive(pid));
    expect(alive(pid)).toBe(false);
  });

  test("interrupting the call kills the children too", async () => {
    // Capture the pid from a file so the interrupted call need not return it.
    const file = `/tmp/notchbee-runner-test-${crypto.randomUUID()}`;
    const fiber = Effect.runFork(run(`sleep 60 & echo $! > ${file}; wait`, 30_000));
    const { existsSync, readFileSync, rmSync } = await import("node:fs");
    await until(() => existsSync(file) && readFileSync(file, "utf8").trim() !== "");
    const pid = Number(readFileSync(file, "utf8").trim());
    expect(alive(pid)).toBe(true);
    await Effect.runPromise(Fiber.interrupt(fiber));
    await until(() => !alive(pid));
    expect(alive(pid)).toBe(false);
    rmSync(file, { force: true });
  });
});
