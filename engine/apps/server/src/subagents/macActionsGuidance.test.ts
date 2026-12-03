import { afterEach, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { setEngineNativeDirectory } from "@t3tools/shared/engineNative";
import {
  setCurrentMacActionsEnabled,
  t3AcpPromptWithInstructions,
  t3OrchestrationPrompt,
  t3OrchestrationSystemPrompt,
} from "@t3tools/provider-core/server/orchestrationInstructions";

setEngineNativeDirectory(fileURLToPath(new URL("../..", import.meta.url)));
const { makeClaudeQueryOptions } = await import("../orchestration-v2/Adapters/ClaudeAdapterV2.ts");
const { buildCodexAdditionalContext } = await import("../provider/CodexDeveloperInstructions.ts");

afterEach(() => setCurrentMacActionsEnabled(true));

const MARKER = "The `mac_*` tools act on the user's Mac";

const claudeOptions = (extra: Record<string, unknown>) =>
  makeClaudeQueryOptions({
    modelSelection: { instanceId: "claude", model: "claude-sonnet-4-5" } as never,
    nativeThreadId: "00000000-0000-4000-8000-000000000000",
    resume: false,
    cwd: null,
    ...extra,
  });
const mcpServers = { "t3-code": { type: "http", url: "http://127.0.0.1:1/mcp" } } as never;

describe("Mac actions guidance", () => {
  test("system-prompt providers: only when enabled and MCP attached", () => {
    expect(t3OrchestrationSystemPrompt(true, false)).toContain(MARKER);
    expect(t3OrchestrationSystemPrompt(true, false)).toContain("mail.google.com");
    setCurrentMacActionsEnabled(false);
    expect(t3OrchestrationSystemPrompt(true, false)).not.toContain(MARKER);
    setCurrentMacActionsEnabled(true);
    expect(t3OrchestrationSystemPrompt(false, false)).toBeUndefined();
  });

  test("Cursor prompt prefix", () => {
    const input = {
      prompt: "hi",
      hasT3Mcp: true,
      hasDeviceTools: false,
      orchestrationDelivered: false,
      deviceInstructionsDelivered: false,
    };
    expect(t3OrchestrationPrompt(input)).toContain(MARKER);
    expect(t3OrchestrationPrompt({ ...input, hasT3Mcp: false })).toBe("hi");
    setCurrentMacActionsEnabled(false);
    expect(t3OrchestrationPrompt(input)).not.toContain(MARKER);
  });

  test("ACP: gated on both, and a change sends it again", () => {
    const state = { interactionMode: "default", hasT3Mcp: true, hasDeviceTools: false } as const;
    expect(
      t3AcpPromptWithInstructions({ prompt: "go", state: { ...state, macActionsEnabled: true } }),
    ).toContain(MARKER);
    expect(
      t3AcpPromptWithInstructions({ prompt: "go", state: { ...state, macActionsEnabled: false } }),
    ).not.toContain(MARKER);
    expect(
      t3AcpPromptWithInstructions({
        prompt: "go",
        state: { ...state, hasT3Mcp: false, macActionsEnabled: true },
      }),
    ).not.toContain(MARKER);
    const again = t3AcpPromptWithInstructions({
      prompt: "go",
      state: { ...state, macActionsEnabled: true },
      previousState: { ...state, macActionsEnabled: false },
    });
    expect(again).toContain(MARKER);
  });

  test("Codex: its own context entry only when enabled", () => {
    const runtime = { model: "gpt-5" };
    expect(
      buildCodexAdditionalContext(runtime, true, "sessions", true).t3_code_mac_actions?.value,
    ).toContain(MARKER);
    expect(
      buildCodexAdditionalContext(runtime, true, "sessions", false).t3_code_mac_actions,
    ).toBeUndefined();
  });

  test("Claude: only when enabled and MCP attached", () => {
    expect(
      JSON.stringify(claudeOptions({ mcpServers, macActionsEnabled: true }).systemPrompt),
    ).toContain(MARKER);
    expect(
      JSON.stringify(claudeOptions({ mcpServers, macActionsEnabled: false }).systemPrompt),
    ).not.toContain(MARKER);
    expect(
      JSON.stringify(claudeOptions({ macActionsEnabled: true }).systemPrompt),
    ).not.toContain(MARKER);
  });
});
