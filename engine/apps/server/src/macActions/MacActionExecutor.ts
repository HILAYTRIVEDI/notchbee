/**
 * Runs one Mac action for a thread: check it is enabled, validate it, ask the user, check again,
 * run it. Nothing runs unless the user approved this exact call. Settings are read on every
 * call, and again after the user answers, because they can change while a card waits.
 */
import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MAC_ACTION_BUILTIN_IDS,
  type MacActionBuiltinId,
  type MacActionsSettings,
  OrchestratorMcpFailure,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as MacActionApproval from "../orchestration-v2/MacActionApproval.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  cleanReason,
  disabledMessage,
  isMacToolEnabled,
  MAC_APPLESCRIPT_TOOL,
  MAC_SHORTCUT_RUN_TOOL,
  MAC_SHORTCUTS_LIST_TOOL,
  MacActionInvalid,
  type MacActionPlan,
  macBuiltinToolName,
  mapProcessFailure,
  OSASCRIPT,
  planAppleScript,
  planBuiltin,
  planShortcutList,
  planShortcutRun,
  SHORTCUTS,
  TIMEOUT_MESSAGE,
} from "./MacActions.ts";
import {
  MAC_ACTION_MAX_OUTPUT_BYTES,
  MAC_ACTION_TIMEOUT_MS,
  MacActionRunner,
  type MacProcessResult,
} from "./MacActionRunner.ts";

const failure = (code: OrchestratorMcpFailure["code"], message: string) =>
  new OrchestratorMcpFailure({ code, message });

const denial = (
  reason: Extract<MacActionApproval.MacActionApprovalOutcome, { status: "denied" }>["reason"],
) =>
  failure(
    "capability_denied",
    reason === "declined"
      ? "The user denied this Mac action. Nothing was run."
      : reason === "interrupted"
        ? "The approval was interrupted before the user answered. Nothing was run."
        : reason === "timed-out"
          ? "The user did not answer in time. Nothing was run."
          : reason === "too-many-pending"
            ? `Too many Mac action approvals are already waiting on this thread (${MacActionApproval.MAC_ACTION_MAX_PENDING_PER_THREAD}). Wait for the user to answer them, then try again. Nothing was run.`
            : reason === "cooling-down"
              ? "The user just denied a Mac action on this thread. Wait a few seconds, and only ask again if it is still needed. Nothing was run."
              : "There is no active turn to ask the user on. Nothing was run.",
  );

type Params = Readonly<Record<string, unknown>>;

const planFor = (tool: string, config: MacActionsSettings, params: Params): MacActionPlan => {
  if (tool === MAC_APPLESCRIPT_TOOL) return planAppleScript(params);
  if (tool === MAC_SHORTCUT_RUN_TOOL) return planShortcutRun(config, params);
  if (tool === MAC_SHORTCUTS_LIST_TOOL) return planShortcutList(config);
  const id = MAC_ACTION_BUILTIN_IDS.find(
    (candidate: MacActionBuiltinId) => macBuiltinToolName(candidate) === tool,
  );
  if (id === undefined) throw new MacActionInvalid(`Unknown Mac action ${tool}.`);
  return planBuiltin(id, params);
};

const plan = (tool: string, config: MacActionsSettings, params: Params) =>
  Effect.try({
    try: () => planFor(tool, config, params),
    catch: (error) =>
      error instanceof MacActionInvalid
        ? failure("invalid_request", error.message)
        : failure("orchestration_error", "The action could not be prepared."),
  });

const textOf = (result: MacProcessResult) => {
  const output = result.stdout.trim();
  const note = result.truncated ? "\n[Output was cut at 64 KiB.]" : "";
  return output === "" ? "Done." : `${output}${note}`;
};

const runProcess = Effect.fn("MacActionExecutor.runProcess")(function* (
  command: string,
  args: ReadonlyArray<string>,
) {
  const runner = yield* MacActionRunner;
  return yield* runner
    .run({
      command,
      args,
      timeoutMs: MAC_ACTION_TIMEOUT_MS,
      maxOutputBytes: MAC_ACTION_MAX_OUTPUT_BYTES,
    })
    .pipe(Effect.mapError((error) => failure("orchestration_error", error.message)));
});

const finish = (tool: "osascript" | "shortcuts", result: MacProcessResult, output: string) =>
  result.timedOut
    ? Effect.fail(failure("orchestration_error", TIMEOUT_MESSAGE))
    : result.exitCode !== 0
      ? Effect.fail(
          failure("orchestration_error", mapProcessFailure(tool, result.stderr, result.exitCode)),
        )
      : Effect.succeed(output);

/** The first `MAC_ACTION_MAX_OUTPUT_BYTES` of a file, without reading the rest. */
export const readBounded = async (path: string): Promise<Buffer | undefined> => {
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(path, "r");
    const buffer = Buffer.alloc(MAC_ACTION_MAX_OUTPUT_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } catch {
    return undefined;
  } finally {
    await handle?.close().catch(() => undefined);
  }
};

/**
 * `shortcuts run` hands its input and output over as files. They live in a private temporary
 * folder that goes away afterwards.
 */
const runShortcut = Effect.fn("MacActionExecutor.runShortcut")(function* (
  name: string,
  input: string | undefined,
) {
  const folder = yield* Effect.tryPromise({
    try: () => mkdtemp(join(tmpdir(), "notchbee-shortcut-")),
    catch: () => failure("orchestration_error", "Could not prepare the Shortcut."),
  });
  return yield* Effect.gen(function* () {
    const inputPath = join(folder, "input.txt");
    const outputPath = join(folder, "output");
    if (input !== undefined) {
      yield* Effect.tryPromise({
        try: () => writeFile(inputPath, input, { mode: 0o600 }),
        catch: () => failure("orchestration_error", "Could not prepare the Shortcut's input."),
      });
    }
    const result = yield* runProcess(SHORTCUTS, [
      "run",
      "--output-path",
      outputPath,
      ...(input === undefined ? [] : ["--input-path", inputPath]),
      "--",
      name,
    ]);
    const written = yield* Effect.promise(() => readBounded(outputPath));
    const output =
      written === undefined
        ? textOf(result)
        : written.includes(0)
          ? `The Shortcut produced non-text output (${written.length} bytes).`
          : written.toString("utf8").trim() || textOf(result);
    return yield* finish("shortcuts", result, output);
  }).pipe(Effect.ensuring(Effect.promise(() => rm(folder, { recursive: true, force: true }))));
});

const execute = (action: MacActionPlan) => {
  switch (action.kind) {
    case "osascript":
      return runProcess(OSASCRIPT, action.args).pipe(
        Effect.flatMap((result) => finish("osascript", result, textOf(result))),
      );
    case "shortcut-run":
      return runShortcut(action.name, action.input);
    case "shortcut-list":
      return Effect.succeed(action.names.join("\n"));
  }
};

/** What every Mac action tool returns: the text the action produced. */
export const runMacAction = Effect.fn("MacActionExecutor.runMacAction")(function* (input: {
  readonly tool: string;
  readonly params: Params;
  readonly threadId: ThreadId;
  /** What the agent said it is for, passed on to the card. */
  readonly reason?: string;
}) {
  const settings = yield* ServerSettings.ServerSettingsService;
  const approvals = yield* MacActionApproval.MacActionApprovalService;
  const readConfig = settings.getSettings.pipe(
    Effect.map((all) => all.macActions),
    Effect.mapError(() =>
      failure("orchestration_error", "The Mac actions settings could not be read."),
    ),
  );

  const config = yield* readConfig;
  if (!isMacToolEnabled(config, input.tool)) {
    return yield* failure("capability_denied", disabledMessage(input.tool));
  }
  const action = yield* plan(input.tool, config, input.params);
  // Listing only reads the user's own allowlist and runs nothing, so it needs no card.
  if (action.kind === "shortcut-list") return { output: yield* execute(action) };

  const reason = cleanReason(input.reason);
  const outcome = yield* approvals.request({
    threadId: input.threadId,
    label: action.label,
    payload: action.payload,
    isRawScript: action.isRawScript,
    ...(reason === undefined ? {} : { reason }),
  });
  if (outcome.status !== "approved") return yield* denial(outcome.reason);

  // The user may have turned the action off, or removed the Shortcut, while the card waited.
  const current = yield* readConfig;
  if (!isMacToolEnabled(current, input.tool)) {
    return yield* failure("capability_denied", disabledMessage(input.tool));
  }
  const approved = yield* plan(input.tool, current, input.params);
  return { output: yield* execute(approved) };
});
