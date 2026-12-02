import { afterEach, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { setEngineNativeDirectory } from "@t3tools/shared/engineNative";
import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "@t3tools/contracts";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import {
  CLAUDE_NATIVE_SUBAGENT_TOOLS,
  getCurrentSubagentMode,
  setCurrentSubagentMode,
  subagentSessionInstructions,
  t3AcpPromptWithInstructions,
  t3OrchestrationPrompt,
  t3OrchestrationSystemPrompt,
} from "@t3tools/provider-core/server/orchestrationInstructions";
import * as Schema from "effect/Schema";

// The server's import graph requires native addons by path; point it at this package's modules.
setEngineNativeDirectory(fileURLToPath(new URL("../..", import.meta.url)));
const { makeClaudeQueryOptions, claudeMcpQueryOverrides } = await import(
  "../orchestration-v2/Adapters/ClaudeAdapterV2.ts"
);
const { codexSubagentConfig, codexThreadRuntimeParams } = await import("../orchestration-v2/Adapters/CodexAdapterV2.ts");
const { buildCodexAdditionalContext } = await import("../provider/CodexDeveloperInstructions.ts");

afterEach(() => setCurrentSubagentMode("sessions"));

const MARKER = "call `delegate_task`, never your own subagent tool";

describe("subagents setting", () => {
  test("defaults to sessions", () => {
    expect(DEFAULT_SERVER_SETTINGS.subagents.mode).toBe("sessions");
  });

  test("a settings file written before this existed decodes to sessions", () => {
    expect(Schema.decodeSync(ServerSettings)({}).subagents).toEqual({ mode: "sessions" });
  });

  test("provider mode is kept, and a patch switches it", () => {
    const patched = applyServerSettingsPatch(DEFAULT_SERVER_SETTINGS, {
      subagents: { mode: "provider" },
    });
    expect(patched.subagents.mode).toBe("provider");
    expect(
      applyServerSettingsPatch(patched, { subagents: { mode: "sessions" } }).subagents.mode,
    ).toBe("sessions");
  });
});

describe("instruction", () => {
  test("only sessions mode has one, and it asks for a title", () => {
    expect(subagentSessionInstructions("sessions")).toContain(MARKER);
    expect(subagentSessionInstructions("sessions")).toContain("title");
    expect(subagentSessionInstructions("provider")).toBe("");
  });

  test("system-prompt and prompt-prefix providers follow the current mode", () => {
    setCurrentSubagentMode("sessions");
    expect(t3OrchestrationSystemPrompt(true, false)).toContain(MARKER);
    setCurrentSubagentMode("provider");
    expect(getCurrentSubagentMode()).toBe("provider");
    expect(t3OrchestrationSystemPrompt(true, false)).not.toContain(MARKER);
  });

  test("a provider without the MCP server gets nothing", () => {
    expect(t3OrchestrationSystemPrompt(false, false)).toBeUndefined();
  });

  test("prompt-prefix providers (Cursor) carry it in sessions mode only", () => {
    const input = {
      prompt: "hi",
      hasT3Mcp: true,
      hasDeviceTools: false,
      orchestrationDelivered: false,
      deviceInstructionsDelivered: false,
    };
    expect(t3OrchestrationPrompt(input)).toContain(MARKER);
    setCurrentSubagentMode("provider");
    expect(t3OrchestrationPrompt(input)).not.toContain(MARKER);
  });

  test("ACP: only in sessions mode, and a mode change sends the instructions again", () => {
    const state = { interactionMode: "default", hasT3Mcp: true, hasDeviceTools: false } as const;
    const sessions = t3AcpPromptWithInstructions({
      prompt: "go",
      state: { ...state, subagentMode: "sessions" },
    });
    const provider = t3AcpPromptWithInstructions({
      prompt: "go",
      state: { ...state, subagentMode: "provider" },
    });
    expect(sessions).toContain(MARKER);
    expect(provider).not.toContain(MARKER);
    const again = t3AcpPromptWithInstructions({
      prompt: "go",
      state: { ...state, subagentMode: "provider" },
      previousState: { ...state, subagentMode: "sessions" },
    });
    expect(again).toContain("<t3_code_instructions>");
    const same = t3AcpPromptWithInstructions({
      prompt: "go",
      state: { ...state, subagentMode: "sessions" },
      previousState: { ...state, subagentMode: "sessions" },
    });
    expect(same).toBe("go");
  });

  test("Codex: its own context entry in sessions mode, none in provider mode", () => {
    const runtime = { model: "gpt-5" };
    const sessions = buildCodexAdditionalContext(runtime, true, "sessions");
    expect(sessions.t3_code_subagents?.value).toContain(MARKER);
    const provider = buildCodexAdditionalContext(runtime, true, "provider");
    expect(provider.t3_code_subagents).toBeUndefined();
  });
});

const claudeOptions = (extra: Record<string, unknown>) =>
  makeClaudeQueryOptions({
    modelSelection: { instanceId: "claude", model: "claude-sonnet-4-5" } as never,
    nativeThreadId: "00000000-0000-4000-8000-000000000000",
    resume: false,
    cwd: null,
    ...extra,
  });

const mcpServers = { "t3-code": { type: "http", url: "http://127.0.0.1:1/mcp" } } as never;

describe("Claude", () => {
  test("sessions mode turns off the native subagent tool and adds the instruction", () => {
    const options = claudeOptions({ mcpServers, subagentMode: "sessions" });
    expect(options.disallowedTools).toEqual([...CLAUDE_NATIVE_SUBAGENT_TOOLS]);
    expect(options.disallowedTools).toContain("Task");
    expect(options.disallowedTools).toContain("Agent");
    expect(JSON.stringify(options.systemPrompt)).toContain(MARKER);
  });

  test("provider mode leaves the tools and prompt as they were", () => {
    const options = claudeOptions({ mcpServers, subagentMode: "provider" });
    expect(options.disallowedTools).toBeUndefined();
    expect(JSON.stringify(options.systemPrompt)).not.toContain(MARKER);
  });

  test("existing disallowed tools are kept, without duplicates", () => {
    const options = claudeOptions({
      mcpServers,
      subagentMode: "sessions",
      disallowedTools: ["Bash", "Agent"],
    });
    expect(options.disallowedTools).toEqual(["Bash", "Agent", "Task"]);
  });

  test("with no T3 MCP server there is no delegate_task, so native subagents stay", () => {
    const options = claudeOptions({ subagentMode: "sessions" });
    expect(options.disallowedTools).toBeUndefined();
  });
});

describe("Claude Mac action pre-approval", () => {
  test("read-only sandboxes still pre-approve mac tools, which have their own card", () => {
    const mcpSession = { endpoint: "http://127.0.0.1:1/mcp", authorizationHeader: "Bearer x" };
    const readOnly = claudeMcpQueryOverrides({ mcpSession, readOnlySandbox: true });
    expect(readOnly.allowedTools).toContain("mcp__t3-code__mac_open_url");
    expect(readOnly.allowedTools).toContain("mcp__t3-code__mac_run_applescript");
    expect(readOnly.allowedTools).toContain("mcp__t3-code__mac_shortcut_run");
    // Other T3 tools that are not read-only stay unapproved there.
    expect(readOnly.allowedTools).not.toContain("mcp__t3-code__*");
    const open = claudeMcpQueryOverrides({ mcpSession, readOnlySandbox: false });
    expect(open.allowedTools).toContain("mcp__t3-code__*");
  });
});

describe("Codex", () => {
  test("an older Codex gets the boolean flags", () => {
    for (const version of [undefined, null, "0.156.1", "0.168.9", "garbage"]) {
      expect(codexSubagentConfig("sessions", version)).toEqual({
        "features.multi_agent": false,
        "features.multi_agent_v2": false,
      });
    }
    expect(codexSubagentConfig("provider", "0.169.0")).toEqual({});
  });

  test("0.169 and later get the v2 table, the only switch that removes spawn_agent there", () => {
    for (const version of ["0.169.0", "0.169.4", "0.170.0", "1.0.0"]) {
      const config = codexSubagentConfig("sessions", version);
      expect(config).toEqual({
        "features.multi_agent": false,
        "features.multi_agent_v2.disable_native_tools": true,
      });
      // A boolean and a table cannot both set the same feature.
      expect("features.multi_agent_v2" in config).toBe(false);
    }
  });

  const mcpSession = { endpoint: "http://127.0.0.1:1/mcp", authorizationHeader: "Bearer x" };

  test("the thread config follows the version of its own app-server", () => {
    const params = (appServerVersion: string | null) =>
      codexThreadRuntimeParams({ threadId: null, mcpSession, appServerVersion }).config;
    expect(params("0.169.0")).toHaveProperty(
      ["features.multi_agent_v2.disable_native_tools"],
      true,
    );
    // Another instance on an older Codex is unaffected by the first one's version.
    expect(params(null)).toHaveProperty(["features.multi_agent_v2"], false);
    expect(params("0.169.0")).toHaveProperty(
      ["features.multi_agent_v2.disable_native_tools"],
      true,
    );
  });

  test("Mac action tools skip Codex's own MCP prompt from 0.169, because they ask on their own card", () => {
    const server = (version: string | null) =>
      codexThreadRuntimeParams({ threadId: null, mcpSession, appServerVersion: version }).config[
        "mcp_servers.t3-code"
      ] as { tools?: Record<string, { approval_mode: string }> };
    const tools = server("0.169.0").tools ?? {};
    expect(tools["mac_open_url"]).toEqual({ approval_mode: "approve" });
    expect(tools["mac_run_applescript"]).toEqual({ approval_mode: "approve" });
    // Nothing else is auto-approved.
    expect(Object.keys(tools).every((name) => name.startsWith("mac_"))).toBe(true);
    expect(server("0.168.0").tools).toBeUndefined();
    expect(server(null).tools).toBeUndefined();
  });

  test("native subagents are only switched off when the engine MCP session is attached", () => {
    const without = codexThreadRuntimeParams({ threadId: null, mcpSession: undefined }).config;
    expect(without).not.toHaveProperty(["features.multi_agent"]);
    expect(without).not.toHaveProperty(["features.multi_agent_v2"]);
    const withSession = codexThreadRuntimeParams({ threadId: null, mcpSession }).config;
    expect(withSession).toHaveProperty(["features.multi_agent"], false);
  });
});
