/**
 * A message to a provider-native subagent promotes it: an app-owned sub-session under the same
 * parent, seeded with the native agent's history, takes the message instead. The twin's id comes
 * from the native thread's, so a second message finds it. The parent gets a completed app-owned
 * task for it, which is what lets the follow-up bookkeeping treat it like any delegated child.
 *
 * The orchestrator passes in its own helpers; keeping them as inputs is what lets this run
 * against a fake projection in tests.
 */
import {
  CommandId,
  isOrchestrationV2WorkActive,
  type OrchestrationV2AppThread,
  type OrchestrationV2Command,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ExecutionNode,
  type OrchestrationV2Run,
  type OrchestrationV2Subagent,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2TurnItem,
  type ProviderInstanceId,
  promotedSubagentThreadId,
  type ThreadId,
} from "@t3tools/contracts";
import { makeSubagentChildThread } from "@t3tools/provider-core/server/subagentProjection";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as Ref from "effect/Ref";

import { isActiveRun } from "./CommandPolicy.ts";
import {
  buildSubagentPromotionContext,
  promotedSubagentTitle,
  withPromotionContext,
} from "./SubagentPromotion.ts";

export const PROMOTION_STILL_RUNNING_MESSAGE =
  "This agent is still working. Message it after it finishes.";

type MessageCommand = Extract<OrchestrationV2Command, { readonly type: "message.dispatch" }>;
type Events = Ref.Ref<Array<OrchestrationV2DomainEvent>>;

export interface PromotionDeps<E> {
  readonly readOnlyError: (command: MessageCommand) => E;
  readonly refusedError: (command: MessageCommand, threadId: ThreadId, reason: string) => E;
  readonly dispatchError: (command: MessageCommand, cause: string) => E;
  /** Includes tombstones. Null when no such thread. */
  readonly findThread: (threadId: ThreadId) => Effect.Effect<OrchestrationV2AppThread | null, E>;
  readonly parentRecords: (
    command: MessageCommand,
    threadId: ThreadId,
  ) => Effect.Effect<
    Pick<
      OrchestrationV2ThreadProjection,
      "thread" | "runs" | "subagents" | "providerTurns" | "attempts"
    >,
    E
  >;
  readonly nativeRecords: (
    command: MessageCommand,
    threadId: ThreadId,
  ) => Effect.Effect<Pick<OrchestrationV2ThreadProjection, "runs" | "turnItems">, E>;
  readonly adapter: (
    command: MessageCommand,
    providerInstanceId: ProviderInstanceId,
  ) => Effect.Effect<{ readonly driver: OrchestrationV2Subagent["driver"] }, E>;
  readonly idAllocator: {
    readonly derive: {
      readonly delegatedTaskNode: (input: { readonly commandId: CommandId }) => OrchestrationV2ExecutionNode["id"];
      readonly delegatedTaskTurnItem: (input: { readonly commandId: CommandId }) => OrchestrationV2TurnItem["id"];
    };
  };
  readonly emit: (
    events: Events,
    command: MessageCommand,
  ) => (event: any) => Effect.Effect<unknown, E>;
  readonly nextTurnItemOrdinal: (
    projection: Pick<OrchestrationV2ThreadProjection, "thread">,
  ) => Effect.Effect<number, E>;
  readonly providerTurnForRun: (
    projection: Pick<OrchestrationV2ThreadProjection, "providerTurns" | "attempts">,
    run: OrchestrationV2Run,
  ) => { readonly id: NonNullable<OrchestrationV2TurnItem["providerTurnId"]> } | undefined;
}

export type PromotionResult =
  | { readonly threadId: ThreadId; readonly text: string; readonly created: boolean };

export const promoteNativeSubagent = Effect.fn("orchestrationV2.dispatch.promoteNativeSubagent")(
  function* <E>(
    deps: PromotionDeps<E>,
    command: MessageCommand,
    native: OrchestrationV2AppThread,
    events: Events,
  ) {
    const parentThreadId = native.lineage.parentThreadId;
    const nativeNodeId = native.forkedFrom?.type === "node" ? native.forkedFrom.nodeId : undefined;
    if (parentThreadId === null) return yield* Effect.fail(deps.readOnlyError(command));
    const promotedId = promotedSubagentThreadId(native.id);
    const existing = yield* deps.findThread(promotedId);
    if (existing !== null) {
      // Only this native agent's own twin: same parent, same project. Anything else holding the id
      // is not ours to send the message to.
      if (
        existing.lineage.parentThreadId !== parentThreadId ||
        existing.projectId !== native.projectId
      ) {
        return yield* Effect.fail(
          deps.dispatchError(
            command,
            `Thread ${promotedId} already exists and does not belong to this subagent's parent. The message was not sent.`,
          ),
        );
      }
      return { threadId: promotedId, text: command.text, created: false as const };
    }
    const parent = yield* deps.parentRecords(command, parentThreadId);
    const nativeTask = parent.subagents.find(
      (task) =>
        task.origin === "provider_native" &&
        (task.id === nativeNodeId || task.childThreadId === native.id),
    );
    const run =
      parent.runs.find((candidate) => candidate.id === nativeTask?.runId) ??
      parent.runs.toSorted((left, right) => right.ordinal - left.ordinal)[0];
    if (run === undefined || run.rootNodeId === null) {
      return yield* Effect.fail(
        deps.dispatchError(command, `Subagent ${native.id} has no parent run to continue under.`),
      );
    }
    const history = yield* deps.nativeRecords(command, native.id);
    // A native agent that is still working owns its provider thread. Promoting now would fork its
    // history mid-run, so the message waits until it finishes.
    if (
      (nativeTask !== undefined && isOrchestrationV2WorkActive(nativeTask.status)) ||
      history.runs.some(isActiveRun)
    ) {
      return yield* Effect.fail(deps.refusedError(command, native.id, PROMOTION_STILL_RUNNING_MESSAGE));
    }
    const adapter = yield* deps.adapter(command, native.providerInstanceId);
    const now = yield* DateTime.now;
    const title = promotedSubagentTitle(native.title);
    const taskId = deps.idAllocator.derive.delegatedTaskNode({
      commandId: CommandId.make(`promote:${native.id}`),
    });
    const task: OrchestrationV2Subagent = {
      id: taskId,
      threadId: parentThreadId,
      runId: run.id,
      parentNodeId: nativeTask?.parentNodeId ?? run.rootNodeId,
      origin: "app_owned",
      createdBy: "user",
      driver: adapter.driver,
      providerInstanceId: native.providerInstanceId,
      providerThreadId: null,
      childThreadId: promotedId,
      nativeTaskRef: null,
      prompt: nativeTask?.prompt ?? "",
      title,
      model: native.modelSelection.model,
      modelSelection: native.modelSelection,
      // The twin's first run is this task's run; its result and status sync back when it ends.
      status: "running",
      result: null,
      startedAt: now,
      completedAt: null,
      updatedAt: now,
    };
    const node: OrchestrationV2ExecutionNode = {
      id: taskId,
      threadId: parentThreadId,
      runId: run.id,
      parentNodeId: task.parentNodeId,
      rootNodeId: run.rootNodeId,
      kind: "subagent",
      status: "running",
      countsForRun: false,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      runtimeRequestId: null,
      checkpointScopeId: null,
      startedAt: now,
      completedAt: null,
    };
    const turnItem: OrchestrationV2TurnItem = {
      id: deps.idAllocator.derive.delegatedTaskTurnItem({
        commandId: CommandId.make(`promote:${native.id}`),
      }),
      threadId: parentThreadId,
      runId: run.id,
      nodeId: taskId,
      providerThreadId: run.providerThreadId,
      providerTurnId: deps.providerTurnForRun(parent, run)?.id ?? null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: yield* deps.nextTurnItemOrdinal(parent),
      status: "running",
      title,
      startedAt: now,
      completedAt: null,
      updatedAt: now,
      type: "subagent",
      subagentId: taskId,
      origin: "app_owned",
      driver: adapter.driver,
      providerInstanceId: native.providerInstanceId,
      childThreadId: promotedId,
      prompt: task.prompt,
      result: null,
    };
    const child: OrchestrationV2AppThread = {
      ...makeSubagentChildThread({
        parentThread: parent.thread,
        childThreadId: promotedId,
        parentNodeId: taskId,
        activeProviderThreadId: null,
        providerInstanceId: native.providerInstanceId,
        modelSelection: native.modelSelection,
        title,
        now,
        createdBy: "user",
        creationSource: command.creationSource,
      }),
      projectId: native.projectId,
      branch: native.branch,
      worktreePath: native.worktreePath,
      runtimeMode: native.runtimeMode,
      interactionMode: native.interactionMode,
    };
    const emitEvent = deps.emit(events, command);
    yield* emitEvent({
      type: "thread.created",
      threadId: promotedId,
      driver: adapter.driver,
      providerInstanceId: native.providerInstanceId,
      occurredAt: now,
      payload: child,
    });
    yield* emitEvent({
      type: "node.updated",
      threadId: parentThreadId,
      runId: run.id,
      nodeId: taskId,
      occurredAt: now,
      payload: node,
    });
    yield* emitEvent({
      type: "subagent.updated",
      threadId: parentThreadId,
      runId: run.id,
      nodeId: taskId,
      occurredAt: now,
      payload: task,
    });
    yield* emitEvent({
      type: "turn-item.updated",
      threadId: parentThreadId,
      runId: run.id,
      nodeId: taskId,
      occurredAt: now,
      payload: turnItem,
    });
    return {
      threadId: promotedId,
      created: true as const,
      text: withPromotionContext(
        buildSubagentPromotionContext({
          title,
          task: task.prompt,
          result: nativeTask?.result ?? null,
          items: history.turnItems,
        }),
        command.text,
      ),
    };
  },
);
