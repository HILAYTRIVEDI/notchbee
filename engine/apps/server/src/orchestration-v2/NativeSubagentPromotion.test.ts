import { describe, expect, test } from "bun:test";
import { CommandId, ThreadId, type OrchestrationV2DomainEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Ref from "effect/Ref";

import {
  PROMOTION_STILL_RUNNING_MESSAGE,
  promoteNativeSubagent,
  type PromotionDeps,
} from "./NativeSubagentPromotion.ts";

const PARENT = ThreadId.make("parent");
const NATIVE = ThreadId.make("native-1");
const PROMOTED = ThreadId.make("promoted:native-1");

const command = {
  type: "message.dispatch",
  commandId: CommandId.make("command-1"),
  threadId: NATIVE,
  text: "keep going",
  creationSource: "user",
} as never;

const thread = (overrides: Record<string, unknown>) =>
  ({
    id: PARENT,
    projectId: "project-1",
    title: "Parent",
    providerInstanceId: "codex",
    modelSelection: { instanceId: "codex", model: "gpt" },
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: PARENT },
    forkedFrom: null,
    creationSource: "user",
    runtimeMode: "approval-required",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    ...overrides,
  }) as never;

const native = thread({
  id: NATIVE,
  title: "/root/weather",
  creationSource: "provider",
  lineage: { parentThreadId: PARENT, relationshipToParent: "subagent", rootThreadId: PARENT },
  forkedFrom: { type: "node", nodeId: "native-node" },
});

interface World {
  existing: unknown;
  nativeStatus: string;
  nativeRuns: Array<{ status: string }>;
}

const harness = (world: World) => {
  const events = Ref.makeUnsafe<Array<OrchestrationV2DomainEvent>>([]);
  const deps = {
    readOnlyError: () => ({ _tag: "ReadOnly" }),
    refusedError: (_c: unknown, _t: unknown, reason: string) => ({ _tag: "Refused", reason }),
    dispatchError: (_c: unknown, cause: string) => ({ _tag: "Dispatch", cause }),
    findThread: (id: string) => Effect.succeed(id === PROMOTED ? world.existing : null),
    parentRecords: () =>
      Effect.succeed({
        thread: thread({}),
        runs: [{ id: "run-1", ordinal: 1, rootNodeId: "root", providerThreadId: null }],
        subagents: [
          {
            id: "native-node",
            origin: "provider_native",
            childThreadId: NATIVE,
            runId: "run-1",
            parentNodeId: "root",
            status: world.nativeStatus,
            prompt: "check the weather",
            result: "sunny",
          },
        ],
        providerTurns: [],
        attempts: [],
      }),
    nativeRecords: () => Effect.succeed({ runs: world.nativeRuns, turnItems: [] }),
    adapter: () => Effect.succeed({ driver: "codex" }),
    idAllocator: {
      derive: {
        delegatedTaskNode: ({ commandId }: { commandId: string }) => `node:${commandId}`,
        delegatedTaskTurnItem: ({ commandId }: { commandId: string }) => `item:${commandId}`,
      },
    },
    emit: (sink: Ref.Ref<Array<OrchestrationV2DomainEvent>>) => (event: unknown) =>
      Ref.update(sink, (all) => [...all, event as OrchestrationV2DomainEvent]),
    nextTurnItemOrdinal: () => Effect.succeed(1),
    providerTurnForRun: () => undefined,
  } as unknown as PromotionDeps<unknown>;
  const run = () =>
    Effect.runPromise(
      promoteNativeSubagent(deps, command, native, events).pipe(Effect.exit),
    );
  return { run, events: () => Ref.getUnsafe(events) };
};

const failureOf = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) throw new Error("expected a failure");
  const fail = exit.cause.reasons.find((reason) => reason._tag === "Fail");
  if (fail === undefined || fail._tag !== "Fail") throw new Error("expected a typed failure");
  return fail.error as { readonly _tag: string; readonly reason?: string; readonly cause?: string };
};

describe("promoteNativeSubagent", () => {
  test("creates the twin once, under the same parent, and sends the message there", async () => {
    const h = harness({ existing: null, nativeStatus: "completed", nativeRuns: [] });
    const exit = await h.run();
    if (!Exit.isSuccess(exit)) throw new Error("expected success");
    expect(exit.value.created).toBe(true);
    expect(exit.value.threadId).toBe(PROMOTED);
    expect(exit.value.text).toContain("keep going");
    expect(exit.value.text).toContain("check the weather");
    const created = h.events().filter((event) => event.type === "thread.created");
    expect(created).toHaveLength(1);
    const child = (created[0] as { payload: { id: string; lineage: { parentThreadId: string } } })
      .payload;
    expect(child.id).toBe(PROMOTED);
    expect(child.lineage.parentThreadId).toBe(PARENT);
  });

  test("a second message finds the twin and creates nothing", async () => {
    const twin = thread({
      id: PROMOTED,
      lineage: { parentThreadId: PARENT, relationshipToParent: "subagent", rootThreadId: PARENT },
    });
    const h = harness({ existing: twin, nativeStatus: "completed", nativeRuns: [] });
    const exit = await h.run();
    if (!Exit.isSuccess(exit)) throw new Error("expected success");
    expect(exit.value).toEqual({ threadId: PROMOTED, text: "keep going", created: false });
    expect(h.events()).toHaveLength(0);
  });

  test("an agent that is still working is not promoted", async () => {
    for (const world of [
      { existing: null, nativeStatus: "running", nativeRuns: [] },
      { existing: null, nativeStatus: "completed", nativeRuns: [{ status: "running" }] },
    ]) {
      const h = harness(world);
      const error = failureOf(await h.run());
      expect(error._tag).toBe("Refused");
      expect(error.reason).toBe(PROMOTION_STILL_RUNNING_MESSAGE);
      expect(h.events()).toHaveLength(0);
    }
  });

  test("a thread that holds the id but belongs to another parent or project is refused", async () => {
    for (const existing of [
      thread({
        id: PROMOTED,
        lineage: { parentThreadId: "someone-else", relationshipToParent: "subagent", rootThreadId: "x" },
      }),
      thread({
        id: PROMOTED,
        projectId: "other-project",
        lineage: { parentThreadId: PARENT, relationshipToParent: "subagent", rootThreadId: PARENT },
      }),
    ]) {
      const h = harness({ existing, nativeStatus: "completed", nativeRuns: [] });
      const error = failureOf(await h.run());
      expect(error._tag).toBe("Dispatch");
      expect(error.cause).toContain("does not belong");
      expect(h.events()).toHaveLength(0);
    }
  });
});
