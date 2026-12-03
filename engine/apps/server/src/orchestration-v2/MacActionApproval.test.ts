import { describe, expect, test } from "bun:test";
import type { OrchestrationV2DomainEvent, RuntimeRequestId } from "@t3tools/contracts";
import { ThreadId } from "@t3tools/contracts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";

import * as EventSink from "./EventSink.ts";
import * as MacActionApproval from "./MacActionApproval.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const threadId = ThreadId.make("thread-1");

interface World {
  /** What the projection says the request's status is. */
  status: "pending" | "resolved" | "cancelled";
  decision: string | undefined;
  runningRun: string | undefined;
  readonly written: Array<OrchestrationV2DomainEvent>;
  /** Parent of each thread, for the root-thread cooldown. */
  readonly parents: Record<string, string>;
}

const makeLayer = (world: World, options?: { readonly denyCooldownMs?: number }) => {
  const run = { id: "run-1", rootNodeId: "node-root" };
  const sink = {
    write: ({ events }: { readonly events: ReadonlyArray<OrchestrationV2DomainEvent> }) =>
      Effect.sync(() => {
        world.written.push(...events);
        return [];
      }),
  };
  const projections = {
    getRunningTurnContext: () =>
      Effect.succeed(
        world.runningRun === undefined
          ? { run: undefined, providerThread: undefined, providerTurn: undefined }
          : {
              run: { ...run, id: world.runningRun },
              providerThread: {
                id: "provider-thread-1",
                driver: "claudeAgent",
                providerInstanceId: "claudeAgent",
                providerSessionId: "provider-session-1",
              },
              providerTurn: { id: "provider-turn-1" },
            },
      ),
    getThread: (id: string) =>
      Effect.succeed({ id, lineage: { parentThreadId: world.parents[id] ?? null } }),
    getNextTurnItemOrdinal: () => Effect.succeed(7),
    getRuntimeRequest: (_thread: unknown, id: RuntimeRequestId) =>
      Effect.succeed({ id, status: world.status, decision: world.decision }),
  };
  let counter = 0;
  const ids = {
    allocate: {
      runtimeRequest: () => Effect.succeed(`request-${++counter}`),
      event: () => Effect.succeed(`event-${++counter}`),
    },
    derive: {
      approvalNode: ({ requestId }: { requestId: string }) => `node-${requestId}`,
      approvalTurnItem: ({ requestId }: { requestId: string }) => `item-${requestId}`,
    },
  };
  return MacActionApproval.makeLayer(options).pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(EventSink.EventSinkV2, sink as never),
        Layer.succeed(ProjectionStore.ProjectionStoreV2, projections as never),
        Layer.succeed(IdAllocator.IdAllocatorV2, ids as never),
      ),
    ),
  );
};

const newWorld = (): World => ({
  status: "pending",
  decision: undefined,
  runningRun: "run-1",
  written: [],
  parents: {},
});

const withService = <A>(
  world: World,
  use: (service: MacActionApproval.MacActionApprovalShape) => Effect.Effect<A>,
  options?: { readonly denyCooldownMs?: number },
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* use(yield* MacActionApproval.MacActionApprovalService);
    }).pipe(Effect.provide(makeLayer(world, options))),
  );

const ask = {
  threadId,
  label: "Open app",
  payload: [{ label: "App", value: "Safari" }],
  reason: "to show the docs",
  isRawScript: false,
};

const requestFor = (world: World) => {
  const event = world.written.find((candidate) => candidate.type === "runtime-request.updated");
  if (event?.type !== "runtime-request.updated") throw new Error("no request was raised");
  return event.payload;
};

describe("MacActionApproval", () => {
  test("raises the card a provider approval would, readable by the notch", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("50 millis");
        const request = requestFor(world);
        expect(request.kind).toBe("mcp-elicitation");
        expect(request.status).toBe("pending");
        expect(request.responseCapability).toEqual({
          type: "live",
          providerSessionId: "provider-session-1",
        });
        const item = world.written.find((event) => event.type === "turn-item.updated");
        if (item?.type !== "turn-item.updated" || item.payload.type !== "approval_request") {
          throw new Error("no approval item");
        }
        expect(item.payload.status).toBe("waiting");
        expect(item.payload.appName).toBe("Open app");
        expect(item.payload.reason).toBe("to show the docs");
        expect(item.payload.macAction).toEqual({
          label: "Open app",
          payload: [{ label: "App", value: "Safari" }],
          reason: "to show the docs",
          isRawScript: false,
        });
        expect(request.nativeRequestRef?.nativeId.startsWith("mac-action:")).toBe(true);
        expect(item.payload.requestKind).toBe("mcp-elicitation");
        const node = world.written.find((event) => event.type === "node.updated");
        if (node?.type !== "node.updated") throw new Error("no node");
        expect(node.payload.kind).toBe("approval_request");
        expect(node.payload.status).toBe("waiting");
        yield* service.resolve(request.id, "accept");
        const outcome = yield* Fiber.join(fiber);
        expect(outcome).toEqual({ status: "approved" });
      }),
    );
  });

  test("waits: nothing is approved until the user answers", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const done = yield* Deferred.make<void>();
        const fiber = yield* Effect.forkChild(
          service.request(ask).pipe(Effect.tap(() => Deferred.succeed(done, undefined))),
        );
        yield* Effect.sleep("300 millis");
        expect(yield* Deferred.isDone(done)).toBe(false);
        yield* service.resolve(requestFor(world).id, "decline");
        expect(yield* Fiber.join(fiber)).toEqual({ status: "denied", reason: "declined" });
      }),
    );
  });

  test("decline and cancel deny; the accept variants approve once", async () => {
    for (const [decision, expected] of [
      ["decline", "denied"],
      ["cancel", "denied"],
      ["accept", "approved"],
      ["acceptForSession", "approved"],
      ["acceptAlways", "approved"],
    ] as const) {
      const world = newWorld();
      const outcome = await withService(world, (service) =>
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(service.request(ask));
          yield* Effect.sleep("30 millis");
          yield* service.resolve(requestFor(world).id, decision);
          return yield* Fiber.join(fiber);
        }),
      );
      expect(outcome.status).toBe(expected);
    }
  });

  test("each call raises its own card: approving one does not approve the next", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const first = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        yield* service.resolve(requestFor(world).id, "accept");
        yield* Fiber.join(first);
        const raised = world.written.filter(
          (event) => event.type === "runtime-request.updated",
        ).length;
        const second = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        expect(
          world.written.filter((event) => event.type === "runtime-request.updated").length,
        ).toBe(raised + 1);
        expect(second.pollUnsafe()).toBeUndefined();
        yield* Fiber.interrupt(second);
      }),
    );
  });

  test("answers to its requests are claimed, so they never reach the provider session", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        const id = requestFor(world).id;
        yield* service.resolve(id, "accept");
        yield* Fiber.join(fiber);
        // A late delivery of the same answer is still not the provider's.
        expect(yield* service.resolve(id, "accept")).toBe(true);
        expect(yield* service.resolve("some-provider-request" as RuntimeRequestId, "accept")).toBe(
          false,
        );
      }),
    );
  });

  test("a decision the projection recorded is honored without the delivery", async () => {
    const world = newWorld();
    const outcome = await withService(world, (service) =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        world.status = "resolved";
        world.decision = "decline";
        return yield* Fiber.join(fiber);
      }),
    );
    expect(outcome).toEqual({ status: "denied", reason: "declined" });
  });

  test("a turn that ended denies and takes the card down", async () => {
    const world = newWorld();
    const outcome = await withService(world, (service) =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        world.runningRun = undefined;
        return yield* Fiber.join(fiber);
      }),
    );
    expect(outcome).toEqual({ status: "denied", reason: "interrupted" });
    const last = world.written.filter((event) => event.type === "runtime-request.updated").at(-1);
    if (last?.type !== "runtime-request.updated") throw new Error("missing");
    expect(last.payload.status).toBe("cancelled");
  });

  test("interrupting the caller withdraws the card", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        yield* Fiber.interrupt(fiber);
        const updates = world.written.filter((event) => event.type === "runtime-request.updated");
        const last = updates.at(-1);
        if (last?.type !== "runtime-request.updated") throw new Error("missing");
        expect(last.payload.status).toBe("cancelled");
        const item = world.written.filter((event) => event.type === "turn-item.updated").at(-1);
        if (item?.type !== "turn-item.updated") throw new Error("missing");
        expect(item.payload.status).toBe("cancelled");
      }),
    );
  });

  test("with no running turn there is nobody to ask: denied, no card", async () => {
    const world = newWorld();
    world.runningRun = undefined;
    const outcome = await withService(world, (service) => service.request(ask));
    expect(outcome).toEqual({ status: "denied", reason: "no-active-turn" });
    expect(world.written).toHaveLength(0);
  });

  test("a fourth pending card on a thread is refused; another thread is not", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const fibers = [];
        for (let index = 0; index < MacActionApproval.MAC_ACTION_MAX_PENDING_PER_THREAD; index++) {
          fibers.push(yield* Effect.forkChild(service.request(ask)));
        }
        yield* Effect.sleep("50 millis");
        expect(yield* service.request(ask)).toEqual({
          status: "denied",
          reason: "too-many-pending",
        });
        // Answering one frees a slot.
        const first = world.written.find((event) => event.type === "runtime-request.updated");
        if (first?.type !== "runtime-request.updated") throw new Error("missing");
        yield* service.resolve(first.payload.id, "accept");
        yield* Fiber.join(fibers[0]!);
        const next = yield* Effect.forkChild(service.request(ask));
        yield* Effect.sleep("30 millis");
        expect(next.pollUnsafe()).toBeUndefined();
        yield* Fiber.interrupt(next);
        for (const fiber of fibers.slice(1)) yield* Fiber.interrupt(fiber);
      }),
    );
  });

  test("a denial starts a cooldown on that thread, which then ends", async () => {
    const world = newWorld();
    await withService(
      world,
      (service) =>
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(service.request(ask));
          yield* Effect.sleep("30 millis");
          yield* service.resolve(requestFor(world).id, "decline");
          expect(yield* Fiber.join(fiber)).toEqual({ status: "denied", reason: "declined" });
          expect(yield* service.request(ask)).toEqual({ status: "denied", reason: "cooling-down" });
          yield* Effect.sleep("300 millis");
          const again = yield* Effect.forkChild(service.request(ask));
          yield* Effect.sleep("30 millis");
          expect(again.pollUnsafe()).toBeUndefined();
          yield* Fiber.interrupt(again);
        }),
      { denyCooldownMs: 250 },
    );
  });

  test("a sixth pending card across threads is refused, even on a thread with room", async () => {
    const world = newWorld();
    await withService(world, (service) =>
      Effect.gen(function* () {
        const fibers = [];
        // Two per thread over three threads: five in all.
        for (const [index, name] of ["a", "a", "b", "b", "c"].entries()) {
          fibers.push(
            yield* Effect.forkChild(service.request({ ...ask, threadId: ThreadId.make(name) })),
          );
          yield* Effect.sleep("10 millis");
          expect(fibers[index]!.pollUnsafe()).toBeUndefined();
        }
        yield* Effect.sleep("30 millis");
        expect(yield* service.request({ ...ask, threadId: ThreadId.make("c") })).toEqual({
          status: "denied",
          reason: "too-many-pending",
        });
        expect(yield* service.request({ ...ask, threadId: ThreadId.make("d") })).toEqual({
          status: "denied",
          reason: "too-many-pending",
        });
        for (const fiber of fibers) yield* Fiber.interrupt(fiber);
        // Slots come back once the cards are gone.
        const again = yield* Effect.forkChild(
          service.request({ ...ask, threadId: ThreadId.make("d") }),
        );
        yield* Effect.sleep("30 millis");
        expect(again.pollUnsafe()).toBeUndefined();
        yield* Fiber.interrupt(again);
      }),
    );
  });

  test("a denial cools down the root thread and its subagents, not unrelated threads", async () => {
    const world = newWorld();
    world.parents = { child: "root", grandchild: "child" };
    await withService(
      world,
      (service) =>
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(
            service.request({ ...ask, threadId: ThreadId.make("grandchild") }),
          );
          yield* Effect.sleep("30 millis");
          yield* service.resolve(requestFor(world).id, "decline");
          expect(yield* Fiber.join(fiber)).toEqual({ status: "denied", reason: "declined" });
          for (const name of ["root", "child", "grandchild"]) {
            expect(yield* service.request({ ...ask, threadId: ThreadId.make(name) })).toEqual({
              status: "denied",
              reason: "cooling-down",
            });
          }
          const other = yield* Effect.forkChild(
            service.request({ ...ask, threadId: ThreadId.make("unrelated") }),
          );
          yield* Effect.sleep("30 millis");
          expect(other.pollUnsafe()).toBeUndefined();
          yield* Fiber.interrupt(other);
          yield* Effect.sleep("300 millis");
          const after = yield* Effect.forkChild(
            service.request({ ...ask, threadId: ThreadId.make("child") }),
          );
          yield* Effect.sleep("30 millis");
          expect(after.pollUnsafe()).toBeUndefined();
          yield* Fiber.interrupt(after);
        }),
      { denyCooldownMs: 250 },
    );
  });
});
