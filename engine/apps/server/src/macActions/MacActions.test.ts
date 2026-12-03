import { describe, expect, test } from "bun:test";
import { DEFAULT_MAC_ACTIONS_SETTINGS, type MacActionsSettings } from "@t3tools/contracts";

import {
  AUTOMATION_DENIED_MESSAGE,
  isMacToolEnabled,
  MacActionInvalid,
  mapProcessFailure,
  planAppleScript,
  planBuiltin,
  planShortcutRun,
} from "./MacActions.ts";

const config = (patch: Partial<MacActionsSettings> = {}): MacActionsSettings => ({
  ...DEFAULT_MAC_ACTIONS_SETTINGS,
  ...patch,
});

const argvAfterSeparator = (args: ReadonlyArray<string>) => args.slice(args.indexOf("--") + 1);
const scriptText = (args: ReadonlyArray<string>) =>
  args
    .slice(0, args.indexOf("--"))
    .filter((_, index, all) => all[index - 1] === "-e")
    .join("\n");

const INJECTIONS = [
  'x"; do shell script "touch /tmp/pwned"; "',
  '" & (do shell script "id") & "',
  "-l evil",
  "-e display dialog 1",
  "--",
  "'; rm -rf ~; '",
  "line one\nline two",
  "$(touch /tmp/pwned)",
];

describe("gating", () => {
  test("defaults advertise every builtin and neither shortcuts nor raw AppleScript", () => {
    const defaults = config();
    expect(isMacToolEnabled(defaults, "mac_open_app")).toBe(true);
    expect(isMacToolEnabled(defaults, "mac_notify")).toBe(true);
    expect(isMacToolEnabled(defaults, "mac_shortcuts_list")).toBe(false);
    expect(isMacToolEnabled(defaults, "mac_shortcut_run")).toBe(false);
    expect(isMacToolEnabled(defaults, "mac_run_applescript")).toBe(false);
  });

  test("the master switch turns everything off", () => {
    const off = config({ enabled: false, shortcuts: ["A"], rawAppleScript: true });
    for (const tool of [
      "mac_open_app",
      "mac_shortcuts_list",
      "mac_shortcut_run",
      "mac_run_applescript",
    ]) {
      expect(isMacToolEnabled(off, tool)).toBe(false);
    }
  });

  test("a builtin switched off is off; a missing key is on", () => {
    const partial = config({ builtins: { open_url: false } });
    expect(isMacToolEnabled(partial, "mac_open_url")).toBe(false);
    expect(isMacToolEnabled(partial, "mac_open_app")).toBe(true);
  });

  test("shortcut tools need at least one enabled Shortcut; raw AppleScript needs its switch", () => {
    const on = config({ shortcuts: ["Morning"], rawAppleScript: true });
    expect(isMacToolEnabled(on, "mac_shortcuts_list")).toBe(true);
    expect(isMacToolEnabled(on, "mac_shortcut_run")).toBe(true);
    expect(isMacToolEnabled(on, "mac_run_applescript")).toBe(true);
  });

  test("unknown tools are never enabled", () => {
    expect(isMacToolEnabled(config(), "mac_format_disk")).toBe(false);
  });
});

describe("argv", () => {
  test("parameters go after `--` and never into the script text", () => {
    for (const value of INJECTIONS) {
      const plans = [
        planBuiltin("open_app", { name: value }),
        planBuiltin("clipboard_set", { text: value }),
        planBuiltin("notify", { title: value, body: value }),
      ];
      for (const plan of plans) {
        if (plan.kind !== "osascript") throw new Error("expected osascript");
        const script = scriptText(plan.args);
        expect(script).not.toContain(value);
        expect(script).not.toContain("pwned");
        expect(argvAfterSeparator(plan.args)).toContain(value);
      }
    }
  });

  test("a value that looks like a flag cannot become one", () => {
    const plan = planBuiltin("open_app", { name: "-l evil" });
    if (plan.kind !== "osascript") throw new Error("expected osascript");
    const separator = plan.args.indexOf("--");
    expect(separator).toBeGreaterThan(0);
    expect(plan.args.slice(0, separator).includes("-l evil")).toBe(false);
    expect(plan.args[separator + 1]).toBe("-l evil");
  });

  test("the script is the same whatever the parameters are", () => {
    const first = planBuiltin("notify", { title: "a", body: "b" });
    const second = planBuiltin("notify", { title: INJECTIONS[0], body: INJECTIONS[1] });
    if (first.kind !== "osascript" || second.kind !== "osascript")
      throw new Error("expected osascript");
    expect(scriptText(first.args)).toBe(scriptText(second.args));
  });

  test("media control sends app and command as argv and refuses others", () => {
    const plan = planBuiltin("media_control", { app: "Music", command: "playpause" });
    if (plan.kind !== "osascript") throw new Error("expected osascript");
    expect(plan.args.slice(0, 2)).toEqual(["-l", "JavaScript"]);
    expect(argvAfterSeparator(plan.args)).toEqual(["Music", "playpause"]);
    expect(() => planBuiltin("media_control", { app: "Safari", command: "play" })).toThrow(
      MacActionInvalid,
    );
    expect(() => planBuiltin("media_control", { app: "Music", command: "play; quit" })).toThrow(
      MacActionInvalid,
    );
  });

  test("open_url takes only http, https and mailto", () => {
    expect(() => planBuiltin("open_url", { url: "https://example.com/a?b=c" })).not.toThrow();
    expect(() => planBuiltin("open_url", { url: "mailto:someone@example.com" })).not.toThrow();
    for (const url of [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "ftp://example.com",
      "x-apple.systempreferences:com.apple.preference.security",
      "not a url",
    ]) {
      expect(() => planBuiltin("open_url", { url })).toThrow(MacActionInvalid);
    }
  });

  test("reveal_in_finder wants an absolute path and expands ~", () => {
    expect(() => planBuiltin("reveal_in_finder", { path: "relative/file" })).toThrow(
      MacActionInvalid,
    );
    const plan = planBuiltin("reveal_in_finder", { path: "~/Desktop" });
    if (plan.kind !== "osascript") throw new Error("expected osascript");
    expect(argvAfterSeparator(plan.args)[0]!.startsWith("/")).toBe(true);
  });

  test("mailto keeps only subject and body and refuses attach", () => {
    const href = (url: string) => {
      const plan = planBuiltin("open_url", { url });
      if (plan.kind !== "osascript") throw new Error("expected osascript");
      return plan.payload[0]!.value;
    };
    expect(href("mailto:a@example.com?cc=b@example.com&subject=Hi%20there&bcc=c@example.com&body=Yo&from=x@y.z")).toBe(
      "mailto:a@example.com?subject=Hi%20there&body=Yo",
    );
    expect(href("mailto:a@example.com?CC=b@example.com")).toBe("mailto:a@example.com");
    expect(href("mailto:a@example.com")).toBe("mailto:a@example.com");
    for (const url of [
      "mailto:a@example.com?attach=/etc/passwd",
      "mailto:a@example.com?subject=x&ATTACH=/etc/passwd",
      "mailto:a@example.com?%61ttach=/etc/passwd",
    ]) {
      expect(() => planBuiltin("open_url", { url })).toThrow(MacActionInvalid);
    }
    expect(href("https://example.com/?cc=keep")).toBe("https://example.com/?cc=keep");
  });

  test("Gmail compose and mailto drafts pass unchanged", () => {
    const href = (url: string) => {
      const plan = planBuiltin("open_url", { url });
      if (plan.kind !== "osascript") throw new Error("expected osascript");
      return plan.payload[0]!.value;
    };
    const subject = encodeURIComponent("Release checklist");
    const body = encodeURIComponent("- Tag build\n- Update notes & changelog\n- Publish");
    const gmail = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${body}`;
    expect(href(gmail)).toBe(gmail);
    const mailto = `mailto:?subject=${subject}&body=${body}`;
    expect(href(mailto)).toBe(mailto);
    const withTo = `mailto:a@example.com?subject=${subject}&body=${body}`;
    expect(href(withTo)).toBe(withTo);
    const longGmail = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${encodeURIComponent("x".repeat(7000))}`;
    expect(href(longGmail)).toBe(longGmail);
  });

  test("parameters must be non-empty strings without NUL", () => {
    expect(() => planBuiltin("open_app", { name: "" })).toThrow(MacActionInvalid);
    expect(() => planBuiltin("open_app", { name: 3 })).toThrow(MacActionInvalid);
    expect(() => planBuiltin("open_app", { name: "a\0b" })).toThrow(MacActionInvalid);
  });

  test("raw AppleScript is the script itself and the card shows all of it", () => {
    const source = 'tell application "Finder" to empty trash';
    const plan = planAppleScript({ script: source });
    if (plan.kind !== "osascript") throw new Error("expected osascript");
    expect(plan.args).toEqual(["-e", source]);
    expect(plan.payload).toEqual([{ label: "Script", value: source }]);
    expect(plan.isRawScript).toBe(true);
  });
});

describe("shortcuts", () => {
  test("only names the user enabled are planned", () => {
    const allowed = config({ shortcuts: ["Morning", "Log water"] });
    expect(planShortcutRun(allowed, { name: "Morning" }).kind).toBe("shortcut-run");
    for (const name of ["morning", "Morning ", "Delete everything", "Morning; id", "-h"]) {
      expect(() => planShortcutRun(allowed, { name })).toThrow(MacActionInvalid);
    }
    expect(() => planShortcutRun(config(), { name: "Morning" })).toThrow(MacActionInvalid);
  });
});

describe("error mapping", () => {
  test("automation permission", () => {
    expect(
      mapProcessFailure(
        "osascript",
        "execution error: Not authorized to send Apple events to Music. (-1743)",
        1,
      ),
    ).toBe(AUTOMATION_DENIED_MESSAGE);
    expect(AUTOMATION_DENIED_MESSAGE).toContain(
      "System Settings → Privacy & Security → Automation",
    );
    expect(mapProcessFailure("osascript", "(-1743)", 1)).toBe(AUTOMATION_DENIED_MESSAGE);
  });

  test("app not running", () => {
    expect(mapProcessFailure("osascript", "Error: APP_NOT_RUNNING: Spotify (-2700)", 1)).toBe(
      "Spotify is not running. Open it first, then try again.",
    );
    expect(
      mapProcessFailure("osascript", "Music got an error: Application isn’t running. (-600)", 1),
    ).toContain("not running");
  });

  test("app not found, shortcut not found, clipboard, cancel", () => {
    expect(mapProcessFailure("osascript", 'Can’t get application "Nope". (-1728)', 1)).toContain(
      "was not found",
    );
    expect(
      mapProcessFailure(
        "shortcuts",
        "Error: The operation couldn’t be completed. Couldn’t find shortcut",
        1,
      ),
    ).toContain("Shortcut was not found");
    expect(
      mapProcessFailure("osascript", "Can’t make some data into the expected type. (-1700)", 1),
    ).toBe("The clipboard does not hold text.");
    expect(mapProcessFailure("osascript", "User canceled. (-128)", 1)).toBe(
      "The action was cancelled.",
    );
  });

  test("an app that is not installed is reported, not asked about", () => {
    expect(mapProcessFailure("osascript", "Error: APP_NOT_FOUND: Nope (-2700)", 1)).toBe(
      "Nope was not found on this Mac. Check the name and try again.",
    );
    const plan = planBuiltin("open_app", { name: "Nope" });
    if (plan.kind !== "osascript") throw new Error("expected osascript");
    // The lookup comes before any Apple event, so macOS never shows "Where is Nope?".
    expect(plan.args.slice(0, 2)).toEqual(["-l", "JavaScript"]);
    expect(scriptText(plan.args)).toContain("fullPathForApplication");
  });

  test("a path that does not exist", () => {
    expect(
      mapProcessFailure(
        "osascript",
        'Can’t make POSIX file "/x" of application "Finder" into type alias. (-1700)',
        1,
      ),
    ).toBe("That file or folder was not found.");
  });

  test("anything else is reported, bounded", () => {
    expect(mapProcessFailure("osascript", "syntax error: boom (-2741)", 1)).toBe(
      "The action failed: syntax error: boom (-2741)",
    );
    expect(mapProcessFailure("osascript", "", 3)).toBe("The action failed: exit code 3");
    expect(mapProcessFailure("osascript", "x".repeat(5_000), 1).length).toBeLessThan(500);
  });
});

describe("hidden characters", () => {
  const hidden = ["a\u202Eb", "a\u200Bb", "a\uFEFFb", "a\u0007b", "a\rb", "a\u001Bb"];
  test("rejected in every free-text field", () => {
    for (const value of hidden) {
      expect(() => planAppleScript({ script: value })).toThrow(MacActionInvalid);
      expect(() => planBuiltin("clipboard_set", { text: value })).toThrow(MacActionInvalid);
      expect(() => planBuiltin("notify", { title: value, body: "x" })).toThrow(MacActionInvalid);
      expect(() => planBuiltin("notify", { title: "x", body: value })).toThrow(MacActionInvalid);
      expect(() => planBuiltin("reveal_in_finder", { path: `/tmp/${value}` })).toThrow(
        MacActionInvalid,
      );
      expect(() => planBuiltin("open_url", { url: `https://example.com/${value}` })).toThrow(
        MacActionInvalid,
      );
      expect(() => planBuiltin("open_app", { name: value })).toThrow(MacActionInvalid);
      expect(() =>
        planShortcutRun(config({ shortcuts: ["A"] }), { name: "A", input: value }),
      ).toThrow(MacActionInvalid);
    }
  });
  test("newlines and tabs stay allowed", () => {
    expect(() => planAppleScript({ script: "line one\n\tline two" })).not.toThrow();
    expect(() => planBuiltin("clipboard_set", { text: "a\nb\tc" })).not.toThrow();
  });
});

describe("mailto line breaks", () => {
  const open = (url: string) => planBuiltin("open_url", { url });
  test("subjects with encoded or raw CR/LF are rejected", () => {
    for (const subject of ["a%0d%0aBcc:x@y.z", "a%0Ab", "a%0DB", "a%0aB"]) {
      expect(() => open(`mailto:a@b.co?subject=${subject}`)).toThrow(MacActionInvalid);
    }
    expect(() => open("mailto:a@b.co?subject=a\nb")).not.toThrow();
  });
  test("a plain subject and a body with newlines are allowed", () => {
    expect(() => open("mailto:a@b.co?subject=Hello%20there&body=one%0Atwo%0D%0Athree")).not.toThrow();
  });
});
