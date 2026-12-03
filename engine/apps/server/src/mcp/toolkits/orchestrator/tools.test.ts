import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { setEngineNativeDirectory } from "@t3tools/shared/engineNative";
import * as Context from "effect/Context";
import { McpSchema } from "effect/ai";

setEngineNativeDirectory(fileURLToPath(new URL("../../../..", import.meta.url)));
const { OrchestratorToolkit } = await import("./tools.ts");

describe("orchestrator tools for subagent sessions", () => {
  const tools = Object.values(OrchestratorToolkit.tools);
  const enabledWhen = (name: string) =>
    Context.getOrUndefined(
      tools.find((tool) => tool.name === name)!.annotations,
      McpSchema.EnabledWhen,
    );

  test("delegate_task and the status, cancel and capability tools are declared", () => {
    const names = tools.map((tool) => tool.name);
    for (const name of ["delegate_task", "task_status", "task_cancel", "orchestrator_capabilities"])
      expect(names).toContain(name);
  });

  test("none of them is gated, so every session and every delegated child sees them", () => {
    for (const name of ["delegate_task", "task_status", "task_cancel", "orchestrator_capabilities"])
      expect(enabledWhen(name)).toBeUndefined();
  });

  test("the delegate_task description tells the agent to name the task", () => {
    const description = tools.find((tool) => tool.name === "delegate_task")!.description;
    expect(description).toContain("title");
  });
});
