/**
 * Approval cards for Mac actions an agent asks for over MCP.
 *
 * A Mac action is not a provider tool call, so no adapter raises its approval. This service
 * raises the same `approval_request` item and runtime request an adapter would, on the calling
 * thread's running turn. Clients answer it through `runtime-request.respond` like any provider
 * approval (the notch's approve/deny). Dispatch records the answer, then the effect worker calls
 * `RuntimeRequestService.respond`, which hands the decision to `resolve` here instead of the
 * provider session, which never knew the request.
 *
 * The call always asks, whatever the thread's runtime mode. "Accept for session" and "accept
 * always" count as one approval: nothing is remembered.
 */
import {
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ExecutionNode,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2TurnItem,
  type ProviderApprovalDecision,
  type RuntimeRequestId,
  type ThreadId,
} from "@t3tools/contracts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as EventSink from "./EventSink.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

export const MAC_ACTION_REQUEST_PREFIX = "mac-action";

/** How long a card waits for an answer before the action is dropped. */
export const MAC_ACTION_APPROVAL_TIMEOUT = Duration.minutes(10);
const WATCH_INTERVAL = Duration.seconds(1);

export interface MacActionApprovalRequest {
  readonly threadId: ThreadId;
  /** One line the card shows as the action, such as "Open app: Safari". */
  readonly summary: string;
  /** Everything the user needs to judge it: parameters, or the full script. */
  readonly detail: string;
}

export type MacActionApprovalOutcome =
  | { readonly status: "approved" }
  | {
      readonly status: "denied";
      readonly reason: "declined" | "interrupted" | "timed-out" | "no-active-turn";
    };

export interface MacActionApprovalShape {
  /** Raises the card and waits for the user. Interrupting the caller withdraws the card. */
  readonly request: (input: MacActionApprovalRequest) => Effect.Effect<MacActionApprovalOutcome>;
  /**
   * Called when a client answered a runtime request. True when the request was a pending Mac
   * action, which is then not for the provider session.
   */
  readonly resolve: (
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision | undefined,
  ) => Effect.Effect<boolean>;
}

export class MacActionApprovalService extends Context.Service<
  MacActionApprovalService,
  MacActionApprovalShape
>()("t3/orchestration-v2/MacActionApproval/MacActionApprovalService") {}

const isApproval = (decision: ProviderApprovalDecision | undefined) =>
  decision === "accept" || decision === "acceptForSession" || decision === "acceptAlways";

export const layer = Layer.effect(
  MacActionApprovalService,
  Effect.gen(function* () {
    const eventSink = yield* EventSink.EventSinkV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const idAllocator = yield* IdAllocator.IdAllocatorV2;
    const waiting = new Map<
      RuntimeRequestId,
      Deferred.Deferred<ProviderApprovalDecision | undefined>
    >();
    // Requests this process raised. Their answers must never reach the provider session, even
    // when the poll below saw the recorded decision before the effect worker delivered it.
    const raised = new Set<RuntimeRequestId>();
    const remember = (requestId: RuntimeRequestId) => {
      raised.add(requestId);
      if (raised.size > 1_000) {
        const oldest = raised.values().next();
        if (!oldest.done) raised.delete(oldest.value);
      }
    };

    const request = Effect.fn("MacActionApproval.request")(function* (input) {
      const context = yield* projections.getRunningTurnContext(input.threadId);
      const { run, providerThread, providerTurn } = context;
      const providerSessionId = providerThread?.providerSessionId ?? null;
      if (
        run === undefined ||
        run.rootNodeId === null ||
        providerThread === undefined ||
        providerTurn === undefined ||
        providerSessionId === null
      ) {
        return { status: "denied", reason: "no-active-turn" } as const;
      }
      const createdAt = yield* DateTime.now;
      const nativeRequestId = `${MAC_ACTION_REQUEST_PREFIX}:${crypto.randomUUID()}`;
      const requestId = yield* idAllocator.allocate.runtimeRequest({
        driver: providerThread.driver,
        providerTurnId: providerTurn.id,
        nativeRequestId,
      });
      const nodeId = idAllocator.derive.approvalNode({ requestId });
      const ordinal = yield* projections.getNextTurnItemOrdinal(input.threadId);
      const node: OrchestrationV2ExecutionNode = {
        id: nodeId,
        threadId: input.threadId,
        runId: run.id,
        parentNodeId: run.rootNodeId,
        rootNodeId: run.rootNodeId,
        kind: "approval_request",
        status: "waiting",
        countsForRun: false,
        providerThreadId: providerThread.id,
        providerTurnId: providerTurn.id,
        nativeItemRef: null,
        runtimeRequestId: requestId,
        checkpointScopeId: null,
        startedAt: createdAt,
        completedAt: null,
      };
      const runtimeRequest: OrchestrationV2RuntimeRequest = {
        id: requestId,
        nodeId,
        providerTurnId: providerTurn.id,
        nativeRequestRef: {
          driver: providerThread.driver,
          nativeId: nativeRequestId,
          strength: "strong",
        },
        // The notch shows this kind with the item's appName as the action and its reason as detail.
        kind: "mcp-elicitation",
        status: "pending",
        responseCapability: { type: "live", providerSessionId },
        createdAt,
        resolvedAt: null,
      };
      const turnItem: OrchestrationV2TurnItem = {
        id: idAllocator.derive.approvalTurnItem({ requestId }),
        threadId: input.threadId,
        runId: run.id,
        nodeId,
        providerThreadId: providerThread.id,
        providerTurnId: providerTurn.id,
        nativeItemRef: null,
        parentItemId: null,
        ordinal,
        status: "waiting",
        title: null,
        startedAt: createdAt,
        completedAt: null,
        updatedAt: createdAt,
        type: "approval_request",
        requestId,
        requestKind: "mcp-elicitation",
        appName: input.summary,
        reason: input.detail,
        prompt: input.detail,
      };
      const event = <Type extends OrchestrationV2DomainEvent["type"]>(
        type: Type,
        payload: Extract<OrchestrationV2DomainEvent, { readonly type: Type }>["payload"],
        occurredAt: DateTime.Utc,
      ) =>
        idAllocator.allocate.event({ threadId: input.threadId, providerSessionId }).pipe(
          Effect.map(
            (id) =>
              ({
                id,
                type,
                threadId: input.threadId,
                runId: run.id,
                nodeId,
                driver: providerThread.driver,
                providerInstanceId: providerThread.providerInstanceId,
                occurredAt,
                payload,
              }) as OrchestrationV2DomainEvent,
          ),
        );
      const withdraw = Effect.gen(function* () {
        const now = yield* DateTime.now;
        yield* eventSink.write({
          events: [
            yield* event(
              "runtime-request.updated",
              { ...runtimeRequest, status: "cancelled", resolvedAt: now },
              now,
            ),
            yield* event("node.updated", { ...node, status: "cancelled", completedAt: now }, now),
            yield* event(
              "turn-item.updated",
              { ...turnItem, status: "cancelled", completedAt: now, updatedAt: now },
              now,
            ),
          ],
        });
      }).pipe(Effect.ignore);

      const answered = yield* Deferred.make<ProviderApprovalDecision | undefined>();
      waiting.set(requestId, answered);
      remember(requestId);
      yield* eventSink.write({
        events: [
          yield* event("node.updated", node, createdAt),
          yield* event("runtime-request.updated", runtimeRequest, createdAt),
          yield* event("turn-item.updated", turnItem, createdAt),
        ],
      });

      // The user's answer reaches `answered` through `resolve`. Dispatch records it before that,
      // so the poll also reads a recorded decision, and it notices the card or the turn ending
      // some other way (interrupt, stop, a client cancelling it), which means no.
      const poll = Effect.gen(function* () {
        const current = yield* projections.getRuntimeRequest(input.threadId, requestId);
        if (current === undefined) return "interrupted" as const;
        if (current.status === "resolved") return { decision: current.decision } as const;
        if (current.status !== "pending") return "interrupted" as const;
        const turn = yield* projections.getRunningTurnContext(input.threadId);
        return turn.run?.id === run.id ? undefined : ("interrupted" as const);
      }).pipe(Effect.orElseSucceed(() => undefined));
      const watch = Effect.gen(function* () {
        while (true) {
          const ended = yield* poll;
          if (ended !== undefined) return ended;
          yield* Effect.sleep(WATCH_INTERVAL);
        }
      });
      const waitForAnswer = Effect.raceFirst(
        Deferred.await(answered).pipe(Effect.map((decision) => ({ decision }) as const)),
        watch,
      ).pipe(Effect.timeoutOption(MAC_ACTION_APPROVAL_TIMEOUT));

      return yield* waitForAnswer.pipe(
        Effect.flatMap((result): Effect.Effect<MacActionApprovalOutcome> => {
          if (result._tag === "None") {
            return withdraw.pipe(Effect.as({ status: "denied", reason: "timed-out" } as const));
          }
          if (result.value === "interrupted") {
            return withdraw.pipe(Effect.as({ status: "denied", reason: "interrupted" } as const));
          }
          return Effect.succeed(
            isApproval(result.value.decision)
              ? ({ status: "approved" } as const)
              : ({ status: "denied", reason: "declined" } as const),
          );
        }),
        // The caller was interrupted: take the card down so it cannot be approved for nothing.
        Effect.onInterrupt(() => withdraw),
        Effect.ensuring(Effect.sync(() => waiting.delete(requestId))),
      );
    });

    const resolve: MacActionApprovalShape["resolve"] = (requestId, decision) =>
      Effect.suspend(() => {
        if (!raised.has(requestId)) return Effect.succeed(false);
        const pending = waiting.get(requestId);
        return pending === undefined
          ? Effect.succeed(true)
          : Deferred.succeed(pending, decision).pipe(Effect.as(true));
      });

    return MacActionApprovalService.of({
      // A failed read of the projection means no turn we can ask on: deny.
      request: (input) =>
        request(input).pipe(
          Effect.catch(() =>
            Effect.succeed({
              status: "denied",
              reason: "no-active-turn",
            } as MacActionApprovalOutcome),
          ),
        ),
      resolve,
    });
  }),
);
