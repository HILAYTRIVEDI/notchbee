import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { setEngineNativeDirectory } from "@t3tools/shared/engineNative";
import { DEFAULT_MAC_ACTIONS_SETTINGS, type MacActionsSettings } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { McpSchema } from "effect/ai";

import * as McpInvocationContext from "../../McpInvocationContext.ts";

// The server's import graph requires native addons by path; point it at this package's modules.
setEngineNativeDirectory(fileURLToPath(new URL("../../../..", import.meta.url)));
const { MacActionsToolkit } = await import("./tools.ts");

const EXPECTED = [
  "mac_shortcuts_list",
  "mac_shortcut_run",
  "mac_open_app",
  "mac_open_url",
  "mac_reveal_in_finder",
  "mac_clipboard_get",
  "mac_clipboard_set",
  "mac_frontmost_app",
  "mac_finder_selection",
  "mac_media_control",
  "mac_notify",
  "mac_run_applescript",
];

const scopeWith = (macActions: MacActionsSettings | undefined) =>
  ({
    environmentId: "env",
    capabilities: new Set(),
    issuedAt: 0,
    requestNamespace: "ns",
    thread: undefined,
    client: undefined,
    ...(macActions === undefined ? {} : { macActions }),
  }) as unknown as McpInvocationContext.McpInvocationScope;

/** What tools/list would advertise for a request carrying `macActions`. */
const advertised = (macActions: MacActionsSettings | undefined) =>
  Effect.runSync(
    Effect.sync(() =>
      Object.values(MacActionsToolkit.tools)
        .filter((tool) => {
          const enabledWhen = Context.getOrUndefined(tool.annotations, McpSchema.EnabledWhen);
          return enabledWhen === undefined ? true : enabledWhen({} as never);
        })
        .map((tool) => tool.name),
    ).pipe(Effect.provideService(McpInvocationContext.McpInvocationContext, scopeWith(macActions))),
  );

describe("advertised tools", () => {
  test("the toolkit declares every Mac action", () => {
    expect(Object.keys(MacActionsToolkit.tools).sort()).toEqual([...EXPECTED].sort());
  });

  test("by default: the builtins, not Shortcuts or raw AppleScript", () => {
    const names = advertised(DEFAULT_MAC_ACTIONS_SETTINGS);
    expect(names).toContain("mac_open_app");
    expect(names).toContain("mac_notify");
    expect(names).not.toContain("mac_shortcuts_list");
    expect(names).not.toContain("mac_shortcut_run");
    expect(names).not.toContain("mac_run_applescript");
    expect(names).toHaveLength(9);
  });

  test("only what is enabled is advertised", () => {
    const names = advertised({
      ...DEFAULT_MAC_ACTIONS_SETTINGS,
      builtins: { open_app: false, notify: false },
      shortcuts: ["Morning"],
      rawAppleScript: true,
    });
    expect(names).not.toContain("mac_open_app");
    expect(names).not.toContain("mac_notify");
    expect(names).toContain("mac_open_url");
    expect(names).toContain("mac_shortcuts_list");
    expect(names).toContain("mac_shortcut_run");
    expect(names).toContain("mac_run_applescript");
  });

  test("nothing is advertised when disabled, or when the request carries no settings", () => {
    expect(
      advertised({ ...DEFAULT_MAC_ACTIONS_SETTINGS, enabled: false, rawAppleScript: true }),
    ).toEqual([]);
    expect(advertised(undefined)).toEqual([]);
  });

  test("every tool takes parameters that serialize as an object", () => {
    for (const tool of Object.values(MacActionsToolkit.tools)) {
      expect(Object.keys(tool.parametersSchema.fields).length).toBeGreaterThan(0);
    }
  });
});
