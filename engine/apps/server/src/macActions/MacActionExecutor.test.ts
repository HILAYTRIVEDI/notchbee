import { describe, expect, test } from "bun:test";
import { type MacActionsSettings, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";

import * as MacActionApproval from "../orchestration-v2/MacActionApproval.ts";
import * as ServerSettings from "../serverSettings.ts";
import { readBounded, runMacAction } from "./MacActionExecutor.ts";
import { MacActionRunner, type MacProcessInput, type MacProcessResult } from "./MacActionRunner.ts";

const threadId = ThreadId.make("thread-1");

const ok = (stdout = ""): MacProcessResult => ({
  stdout,
  stderr: "",
  exitCode: 0,
  timedOut: false,
  truncated: false,
});

interface Harness {
  readonly runs: Array<MacProcessInput>;
  readonly asked: Array<MacActionApproval.MacActionApprovalRequest>;
  readonly call: (
    tool: string,
    params: Record<string, unknown>,
    options?: {
      readonly reason?: string;
      readonly onAsk?: () => Effect.Effect<void>;
    },
  ) => Promise<Exit.Exit<{ readonly output: string }, { readonly message: string }>>;
}

const harness = (options: {
  readonly config?: Partial<MacActionsSettings>;
  /** Settings the user has after the card is answered. */
  readonly afterApproval?: Partial<MacActionsSettings>;
  readonly outcome?: MacActionApproval.MacActionApprovalOutcome;
  readonly run?: (input: MacProcessInput) => MacProcessResult;
}): Harness => {
  const runs: Array<MacProcessInput> = [];
  const asked: Array<MacActionApproval.MacActionApprovalRequest> = [];
  const call: Harness["call"] = (tool, params, callOptions) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const settings = yield* ServerSettings.ServerSettingsService;
        const approvals = Layer.succeed(
          MacActionApproval.MacActionApprovalService,
          MacActionApproval.MacActionApprovalService.of({
            request: (input) =>
              Effect.gen(function* () {
                asked.push(input);
                if (options.afterApproval !== undefined) {
                  yield* settings.updateSettings({ macActions: options.afterApproval });
                }
                if (callOptions?.onAsk) yield* callOptions.onAsk();
                return options.outcome ?? { status: "approved" as const };
              }),
            resolve: () => Effect.succeed(false),
          }),
        );
        const runner = Layer.succeed(
          MacActionRunner,
          MacActionRunner.of({
            run: (input) =>
              Effect.sync(() => {
                runs.push(input);
                return options.run ? options.run(input) : ok("done");
              }),
          }),
        );
        return yield* runMacAction({
          tool,
          params,
          threadId,
          ...(callOptions?.reason === undefined ? {} : { reason: callOptions.reason }),
        }).pipe(Effect.provide(Layer.merge(approvals, runner)));
      }).pipe(
        Effect.provide(
          ServerSettings.ServerSettingsService.layerTest({ macActions: options.config }),
        ),
        Effect.exit,
      ),
    ) as ReturnType<Harness["call"]>;
  return { runs, asked, call };
};

const failureMessage = (exit: Exit.Exit<unknown, { readonly message: string }>) => {
  if (Exit.isSuccess(exit)) throw new Error("expected a failure");
  const reason = exit.cause.reasons.find((candidate) => candidate._tag === "Fail");
  if (reason === undefined || reason._tag !== "Fail") throw new Error("expected a typed failure");
  return reason.error.message;
};

describe("approval", () => {
  test("the user is asked first, with what will run, and then it runs", async () => {
    const h = harness({});
    const exit = await h.call("mac_open_app", { name: "Safari" }, { reason: "to show the docs" });
    expect(Exit.isSuccess(exit) && exit.value.output).toBe("done");
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]!.threadId).toBe(threadId);
    expect(h.asked[0]!.label).toBe("Open app");
    expect(h.asked[0]!.payload).toEqual([{ label: "App", value: "Safari" }]);
    expect(h.asked[0]!.reason).toBe("to show the docs");
    expect(h.asked[0]!.isRawScript).toBe(false);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]!.command).toBe("/usr/bin/osascript");
  });

  test("a denial runs nothing and says so", async () => {
    for (const reason of [
      "declined",
      "interrupted",
      "timed-out",
      "no-active-turn",
      "too-many-pending",
      "cooling-down",
    ] as const) {
      const h = harness({ outcome: { status: "denied", reason } });
      const exit = await h.call("mac_open_app", { name: "Safari" });
      expect(failureMessage(exit)).toContain("Nothing was run");
      expect(h.runs).toHaveLength(0);
    }
  });

  test("every tool that acts asks, whatever it does", async () => {
    const h = harness({ config: { shortcuts: ["Morning"], rawAppleScript: true } });
    const calls: Array<[string, Record<string, unknown>]> = [
      ["mac_open_app", { name: "Safari" }],
      ["mac_open_url", { url: "https://example.com" }],
      ["mac_reveal_in_finder", { path: "/tmp" }],
      ["mac_clipboard_get", {}],
      ["mac_clipboard_set", { text: "hi" }],
      ["mac_frontmost_app", {}],
      ["mac_finder_selection", {}],
      ["mac_media_control", { app: "Music", command: "pause" }],
      ["mac_notify", { title: "t", body: "b" }],
      ["mac_shortcut_run", { name: "Morning" }],
      ["mac_run_applescript", { script: "return 1" }],
    ];
    for (const [tool, params] of calls) {
      const before = h.asked.length;
      const exit = await h.call(tool, params);
      expect(Exit.isSuccess(exit)).toBe(true);
      expect(h.asked.length).toBe(before + 1);
    }
  });

  test("raw AppleScript shows the whole script on the card", async () => {
    const h = harness({ config: { rawAppleScript: true } });
    const script = 'tell application "Finder"\nempty trash\nend tell';
    await h.call("mac_run_applescript", { script });
    expect(h.asked[0]!.payload).toEqual([{ label: "Script", value: script }]);
    expect(h.asked[0]!.isRawScript).toBe(true);
    expect(h.runs[0]!.args).toEqual(["-e", script]);
  });

  test("the card shows the parsed URL that opens, never the raw text, and the reason apart", async () => {
    const h = harness({});
    await h.call(
      "mac_open_url",
      { url: "  https://EXAMPLE.com/a b  " },
      { reason: `${"x".repeat(200)}\n\n  line two ${"y".repeat(200)}` },
    );
    expect(h.asked[0]!.payload).toEqual([{ label: "URL", value: "https://example.com/a%20b" }]);
    expect(h.runs[0]!.args.at(-1)).toBe("https://example.com/a%20b");
    expect(h.asked[0]!.reason!.length).toBeLessThanOrEqual(300);
    expect(h.asked[0]!.reason).not.toContain("\n");
  });

  test("clipboard text, notification fields and Shortcut input are sent whole", async () => {
    const long = "z".repeat(5000);
    const h = harness({ config: { shortcuts: ["Morning"] } });
    await h.call("mac_clipboard_set", { text: long });
    await h.call("mac_notify", { title: "T", body: "B\nC" });
    await h.call("mac_shortcut_run", { name: "Morning", input: long });
    expect(h.asked[0]!.payload).toEqual([{ label: "Text", value: long }]);
    expect(h.asked[1]!.payload).toEqual([
      { label: "Title", value: "T" },
      { label: "Body", value: "B\nC" },
    ]);
    expect(h.asked[2]!.payload).toEqual([
      { label: "Shortcut", value: "Morning" },
      { label: "Input", value: long },
    ]);
  });

  test("a rate-limited call says why and runs nothing", async () => {
    const h = harness({ outcome: { status: "denied", reason: "too-many-pending" } });
    const exit = await h.call("mac_open_app", { name: "Safari" });
    expect(failureMessage(exit)).toContain("Too many Mac action approvals");
    expect(h.runs).toHaveLength(0);
  });

  test("a call invalid on its face never reaches the user", async () => {
    const h = harness({});
    const exit = await h.call("mac_open_url", { url: "file:///etc/passwd" });
    expect(failureMessage(exit)).toContain("http, https and mailto");
    expect(h.asked).toHaveLength(0);
    expect(h.runs).toHaveLength(0);
  });
});

describe("gating", () => {
  test("a disabled tool is refused without asking or running", async () => {
    const h = harness({ config: { builtins: { open_app: false } } });
    const exit = await h.call("mac_open_app", { name: "Safari" });
    expect(failureMessage(exit)).toContain("turned off");
    expect(h.asked).toHaveLength(0);
    expect(h.runs).toHaveLength(0);
  });

  test("the master switch refuses every tool", async () => {
    const h = harness({ config: { enabled: false } });
    const exit = await h.call("mac_notify", { title: "t", body: "b" });
    expect(Exit.isFailure(exit)).toBe(true);
    expect(h.runs).toHaveLength(0);
  });

  test("raw AppleScript is refused while off, even with the call in hand", async () => {
    const h = harness({});
    const exit = await h.call("mac_run_applescript", { script: 'do shell script "id"' });
    expect(failureMessage(exit)).toContain("turned off");
    expect(h.asked).toHaveLength(0);
    expect(h.runs).toHaveLength(0);
  });

  test("turning an action off while its card waits stops it", async () => {
    const h = harness({ afterApproval: { enabled: false } });
    const exit = await h.call("mac_open_app", { name: "Safari" });
    expect(Exit.isFailure(exit)).toBe(true);
    expect(h.asked).toHaveLength(1);
    expect(h.runs).toHaveLength(0);
  });

  test("turning raw AppleScript off while its card waits stops it", async () => {
    const h = harness({
      config: { rawAppleScript: true },
      afterApproval: { rawAppleScript: false },
    });
    const exit = await h.call("mac_run_applescript", { script: "return 1" });
    expect(Exit.isFailure(exit)).toBe(true);
    expect(h.runs).toHaveLength(0);
  });
});

describe("shortcuts", () => {
  test("the allowlist is enforced", async () => {
    const h = harness({ config: { shortcuts: ["Morning"] } });
    const refused = await h.call("mac_shortcut_run", { name: "Delete everything" });
    expect(failureMessage(refused)).toContain("not one of the Shortcuts the user enabled");
    expect(h.asked).toHaveLength(0);
    expect(h.runs).toHaveLength(0);

    const allowed = await h.call("mac_shortcut_run", { name: "Morning" });
    expect(Exit.isSuccess(allowed)).toBe(true);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]!.command).toBe("/usr/bin/shortcuts");
    // The name follows `--`, so it can never be read as an option.
    expect(h.runs[0]!.args.slice(-2)).toEqual(["--", "Morning"]);
    expect(h.runs[0]!.args[0]).toBe("run");
  });

  test("a Shortcut removed while its card waits does not run", async () => {
    const h = harness({ config: { shortcuts: ["Morning"] }, afterApproval: { shortcuts: [] } });
    const exit = await h.call("mac_shortcut_run", { name: "Morning" });
    expect(Exit.isFailure(exit)).toBe(true);
    expect(h.runs).toHaveLength(0);
  });

  test("input travels as a file path, not on the command line", async () => {
    const h = harness({ config: { shortcuts: ["Echo"] } });
    await h.call("mac_shortcut_run", { name: "Echo", input: "-o /etc/passwd; echo hi" });
    const args = h.runs[0]!.args;
    expect(args).toContain("--input-path");
    expect(args.some((arg) => arg.includes("echo hi"))).toBe(false);
  });

  test("listing returns only the enabled names", async () => {
    const h = harness({ config: { shortcuts: ["A", "B"] } });
    const exit = await h.call("mac_shortcuts_list", {});
    expect(Exit.isSuccess(exit) && exit.value.output).toBe("A\nB");
    expect(h.runs).toHaveLength(0);
    expect(h.asked).toHaveLength(0);
  });
});

describe("failures", () => {
  const failing = (result: Partial<MacProcessResult>) =>
    harness({ run: () => ({ ...ok(), exitCode: 1, ...result }) });

  test("automation permission denied", async () => {
    const h = failing({
      stderr: "execution error: Not authorized to send Apple events to Music. (-1743)",
    });
    const message = failureMessage(
      await h.call("mac_media_control", { app: "Music", command: "play" }),
    );
    expect(message).toContain("System Settings → Privacy & Security → Automation");
  });

  test("app not running", async () => {
    const h = failing({ stderr: "Error: APP_NOT_RUNNING: Spotify (-2700)" });
    const message = failureMessage(
      await h.call("mac_media_control", { app: "Spotify", command: "play" }),
    );
    expect(message).toBe("Spotify is not running. Open it first, then try again.");
  });

  test("shortcut not found", async () => {
    const h = harness({
      config: { shortcuts: ["Gone"] },
      run: () => ({
        ...ok(),
        exitCode: 1,
        stderr: "Error: The operation couldn’t be completed. Couldn’t find shortcut",
      }),
    });
    const message = failureMessage(await h.call("mac_shortcut_run", { name: "Gone" }));
    expect(message).toContain("Shortcut was not found");
  });

  test("timeout", async () => {
    const h = failing({ exitCode: null, timedOut: true });
    const message = failureMessage(await h.call("mac_frontmost_app", {}));
    expect(message).toContain("30 seconds");
  });

  test("the runner is given a timeout and an output cap", async () => {
    const h = harness({});
    await h.call("mac_frontmost_app", {});
    expect(h.runs[0]!.timeoutMs).toBe(30_000);
    expect(h.runs[0]!.maxOutputBytes).toBeGreaterThan(0);
  });

  test("a cut output says so", async () => {
    const h = harness({ run: () => ({ ...ok("lots"), truncated: true }) });
    const exit = await h.call("mac_clipboard_get", {});
    expect(Exit.isSuccess(exit) && exit.value.output).toContain("Output was cut");
  });
});

describe("Shortcut output", () => {
  test("reads at most 64 KiB of the output file", async () => {
    const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const folder = await mkdtemp(join(tmpdir(), "notchbee-test-"));
    try {
      const big = join(folder, "big");
      await writeFile(big, Buffer.alloc(5 * 1024 * 1024, 0x61));
      const bytes = await readBounded(big);
      expect(bytes?.length).toBe(64 * 1024);
      const small = join(folder, "small");
      await writeFile(small, "hello");
      expect((await readBounded(small))?.toString()).toBe("hello");
      expect(await readBounded(join(folder, "missing"))).toBeUndefined();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
