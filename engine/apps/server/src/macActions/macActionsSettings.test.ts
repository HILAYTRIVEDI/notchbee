import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SERVER_SETTINGS,
  MAC_ACTION_BUILTIN_IDS,
  ServerSettings,
} from "@t3tools/contracts";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import * as Schema from "effect/Schema";

describe("macActions settings", () => {
  test("defaults: on, every builtin on, no Shortcuts, raw AppleScript off", () => {
    const { macActions } = DEFAULT_SERVER_SETTINGS;
    expect(macActions.enabled).toBe(true);
    expect(macActions.shortcuts).toEqual([]);
    expect(macActions.rawAppleScript).toBe(false);
    for (const id of MAC_ACTION_BUILTIN_IDS) expect(macActions.builtins[id]).toBe(true);
  });

  test("a settings file written before this existed decodes to the defaults", () => {
    const decoded = Schema.decodeSync(ServerSettings)({});
    expect(decoded.macActions).toEqual(DEFAULT_SERVER_SETTINGS.macActions);
  });

  test("a partial stored value fills in what is missing", () => {
    const decoded = Schema.decodeSync(ServerSettings)({
      macActions: { builtins: { open_app: false }, shortcuts: ["Morning"] },
    });
    expect(decoded.macActions.enabled).toBe(true);
    expect(decoded.macActions.rawAppleScript).toBe(false);
    expect(decoded.macActions.builtins).toEqual({ open_app: false });
    expect(decoded.macActions.shortcuts).toEqual(["Morning"]);
  });

  test("a patch merges per field; shortcuts replace the list", () => {
    const first = applyServerSettingsPatch(DEFAULT_SERVER_SETTINGS, {
      macActions: { rawAppleScript: true, builtins: { notify: false }, shortcuts: ["A", "B"] },
    });
    expect(first.macActions.rawAppleScript).toBe(true);
    expect(first.macActions.builtins.notify).toBe(false);
    expect(first.macActions.builtins.open_app).toBe(true);
    expect(first.macActions.enabled).toBe(true);
    const second = applyServerSettingsPatch(first, {
      macActions: { shortcuts: ["C"], enabled: false },
    });
    expect(second.macActions.shortcuts).toEqual(["C"]);
    expect(second.macActions.enabled).toBe(false);
    expect(second.macActions.rawAppleScript).toBe(true);
  });
});
