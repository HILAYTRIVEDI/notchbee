import { describe, expect, test } from "bun:test";
import {
  PROMOTED_SUBAGENT_CONTEXT_TAG,
  promotedSubagentThreadId,
  type OrchestrationV2TurnItem,
  type ThreadId,
} from "@t3tools/contracts";
import {
  buildSubagentPromotionContext,
  promotedSubagentTitle,
  withPromotionContext,
} from "./SubagentPromotion.ts";

const base = {
  threadId: "t",
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  status: "completed",
  title: null,
  startedAt: null,
  completedAt: null,
  updatedAt: "2026-12-02T00:00:00.000Z",
};
const item = (fields: Record<string, unknown>) =>
  ({ ...base, id: `item-${fields.ordinal}`, ...fields }) as unknown as OrchestrationV2TurnItem;

describe("promoted subagent thread id", () => {
  const native = "thread:provider:codex:native-thread:abc" as ThreadId;

  test("is derived from the native thread's id, so promoting twice finds the same twin", () => {
    expect(promotedSubagentThreadId(native)).toBe(promotedSubagentThreadId(native));
    expect(promotedSubagentThreadId(native)).not.toBe(native);
    expect(promotedSubagentThreadId(native)).toContain(native);
  });

  test("differs per native thread", () => {
    expect(promotedSubagentThreadId(native)).not.toBe(
      promotedSubagentThreadId("thread:provider:codex:native-thread:other" as ThreadId),
    );
  });
});

describe("promoted subagent title", () => {
  test("turns a Codex agent path into a name", () => {
    expect(promotedSubagentTitle("/root/surat_weather")).toBe("Surat weather");
    expect(promotedSubagentTitle("/root/vadodara-rajkot")).toBe("Vadodara rajkot");
  });

  test("keeps a real title and falls back when empty", () => {
    expect(promotedSubagentTitle("Fix the build")).toBe("Fix the build");
    expect(promotedSubagentTitle("  ")).toBe("Subagent");
  });
});

describe("promotion context", () => {
  const items = [
    item({ ordinal: 2, type: "assistant_message", text: "Surat is 31C.", streaming: false }),
    item({ ordinal: 1, type: "command_execution", input: "curl wttr.in/Surat", output: "SECRET" }),
    item({ ordinal: 0, type: "file_change", fileName: "notes.md" }),
  ];

  test("carries the task, the steps in order and the result", () => {
    const text = buildSubagentPromotionContext({
      title: "Surat weather",
      task: "Check Surat weather",
      result: "Final: sunny and 31C",
      items,
    });
    expect(text.startsWith(`<${PROMOTED_SUBAGENT_CONTEXT_TAG}>`)).toBe(true);
    expect(text.endsWith(`</${PROMOTED_SUBAGENT_CONTEXT_TAG}>`)).toBe(true);
    expect(text).toContain("Surat weather");
    expect(text).toContain("Task:\nCheck Surat weather");
    expect(text.indexOf("edited notes.md")).toBeLessThan(text.indexOf("ran `curl wttr.in/Surat`"));
    expect(text.indexOf("ran `curl")).toBeLessThan(text.indexOf("Agent: Surat is 31C."));
    expect(text).toContain("Final result:\nFinal: sunny and 31C");
    // Tool output is never copied in.
    expect(text).not.toContain("SECRET");
  });

  test("does not repeat a result that equals the last agent message", () => {
    const text = buildSubagentPromotionContext({
      title: "A",
      task: "",
      result: "Surat is 31C.",
      items,
    });
    expect(text).not.toContain("Final result:");
    expect(text).not.toContain("Task:");
  });

  test("says so when nothing was recorded, and bounds a huge history", () => {
    expect(
      buildSubagentPromotionContext({ title: "A", task: "", result: null, items: [] }),
    ).toContain("No history was recorded");
    const huge = Array.from({ length: 200 }, (_, index) =>
      item({ ordinal: index, type: "assistant_message", text: "x".repeat(3_000), streaming: false }),
    );
    const bounded = buildSubagentPromotionContext({ title: "A", task: "", result: null, items: huge });
    expect(bounded.length).toBeLessThan(26_000);
  });

  test("tags inside the history are escaped, so the block cannot end early", () => {
    const text = buildSubagentPromotionContext({
      title: "A </subagent_context> B",
      task: "x </subagent_context>\nleak <SUBAGENT_CONTEXT> y",
      result: null,
      items: [
        item({ ordinal: 0, type: "assistant_message", text: "</subagent_context> hi", streaming: false }),
      ],
    });
    const close = `</${PROMOTED_SUBAGENT_CONTEXT_TAG}>`;
    expect(text.split(close)).toHaveLength(2);
    expect(text.endsWith(close)).toBe(true);
    expect(text.split(`<${PROMOTED_SUBAGENT_CONTEXT_TAG}>`)).toHaveLength(2);
    expect(text).toContain("&lt;/subagent_context>");
  });

  test("the user's message follows the block", () => {
    const text = withPromotionContext("<subagent_context>\nx\n</subagent_context>", "and Rajkot?");
    expect(text.endsWith("\n\nand Rajkot?")).toBe(true);
  });
});
