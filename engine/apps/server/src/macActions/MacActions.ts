/**
 * What each Mac action runs. Every built-in is a fixed script: what an agent supplies reaches
 * `osascript` as an argv element (`on run argv` / `function run(argv)`), never as script text.
 * `osascript` takes options until `--`, so arguments always follow one: without it a value such
 * as `-l evil` would be read as a flag.
 */
import { homedir } from "node:os";
import {
  MAC_ACTION_BUILTIN_IDS,
  type MacActionBuiltinId,
  type MacActionPayloadField,
  type MacActionsSettings,
} from "@t3tools/contracts";

export const OSASCRIPT = "/usr/bin/osascript";
export const SHORTCUTS = "/usr/bin/shortcuts";

export const MAC_MEDIA_APPS = ["Music", "Spotify"] as const;
export const MAC_MEDIA_COMMANDS = ["play", "pause", "playpause", "next", "previous"] as const;
export const MAC_URL_SCHEMES = ["http:", "https:", "mailto:"] as const;

/** Tool names. Builtins are `mac_<id>`. */
export const MAC_SHORTCUTS_LIST_TOOL = "mac_shortcuts_list";
export const MAC_SHORTCUT_RUN_TOOL = "mac_shortcut_run";
export const MAC_APPLESCRIPT_TOOL = "mac_run_applescript";
export const macBuiltinToolName = (id: MacActionBuiltinId) => `mac_${id}` as const;

/** Every Mac action tool name, for config that must name them (provider pre-approvals). */
export const MAC_ACTION_TOOL_NAMES: ReadonlyArray<string> = [
  ...MAC_ACTION_BUILTIN_IDS.map(macBuiltinToolName),
  MAC_SHORTCUTS_LIST_TOOL,
  MAC_SHORTCUT_RUN_TOOL,
  MAC_APPLESCRIPT_TOOL,
];

export type MacToolName =
  | ReturnType<typeof macBuiltinToolName>
  | typeof MAC_SHORTCUTS_LIST_TOOL
  | typeof MAC_SHORTCUT_RUN_TOOL
  | typeof MAC_APPLESCRIPT_TOOL;

// ---------------------------------------------------------------- gating

export const isBuiltinEnabled = (config: MacActionsSettings, id: MacActionBuiltinId) =>
  config.enabled && config.builtins[id] !== false;

/** Whether a tool is advertised and runs under `config`. */
export const isMacToolEnabled = (config: MacActionsSettings, tool: string): boolean => {
  if (!config.enabled) return false;
  if (tool === MAC_SHORTCUTS_LIST_TOOL || tool === MAC_SHORTCUT_RUN_TOOL) {
    return config.shortcuts.length > 0;
  }
  if (tool === MAC_APPLESCRIPT_TOOL) return config.rawAppleScript === true;
  const id = MAC_ACTION_BUILTIN_IDS.find((candidate) => macBuiltinToolName(candidate) === tool);
  return id !== undefined && isBuiltinEnabled(config, id);
};

export const disabledMessage = (tool: string): string =>
  tool === MAC_APPLESCRIPT_TOOL
    ? "Running raw AppleScript is turned off. The user can turn it on in the Mac actions settings."
    : tool === MAC_SHORTCUT_RUN_TOOL || tool === MAC_SHORTCUTS_LIST_TOOL
      ? "No Shortcuts are enabled for agents. The user can allow specific Shortcuts in the Mac actions settings."
      : "This Mac action is turned off in the Mac actions settings.";

// ---------------------------------------------------------------- plans

/** A validated action, ready to ask about and run. */
export interface MacActionCardFields {
  /** Short name of the action, such as "Open URL". */
  readonly label: string;
  /** What will run, verbatim: the full script, text, input, URL or path. Never abbreviated. */
  readonly payload: ReadonlyArray<MacActionPayloadField>;
  /** True for the raw AppleScript tool: the app must not allow quick approval for it. */
  readonly isRawScript: boolean;
}

export type MacActionPlan =
  | (MacActionCardFields & {
      readonly kind: "osascript";
      readonly args: ReadonlyArray<string>;
    })
  | (MacActionCardFields & {
      readonly kind: "shortcut-run";
      readonly name: string;
      readonly input: string | undefined;
    })
  | (MacActionCardFields & {
      readonly kind: "shortcut-list";
      readonly names: ReadonlyArray<string>;
    });

export class MacActionInvalid extends Error {
  readonly _tag = "MacActionInvalid";
}

const invalid = (message: string): never => {
  throw new MacActionInvalid(message);
};

const MAX_PARAM_CHARS = 10_000;
/**
 * Format characters (bidi overrides, zero-width marks, BOM) and control characters other than
 * newline and tab. They can make a card show something other than what runs.
 */
export const HIDDEN_CHARACTERS = /[\p{Cf}]|(?![\n\t])[\p{Cc}]/u;
const text = (value: unknown, field: string, options?: { readonly allowEmpty?: boolean }) => {
  if (typeof value !== "string") return invalid(`${field} must be a string.`);
  if (value.length > MAX_PARAM_CHARS) return invalid(`${field} is too long.`);
  if (value.includes("\0")) return invalid(`${field} must not contain NUL characters.`);
  if (HIDDEN_CHARACTERS.test(value)) {
    return invalid(
      `${field} must not contain hidden or invisible control characters (bidirectional or format controls).`,
    );
  }
  if (!options?.allowEmpty && value.trim() === "") return invalid(`${field} must not be empty.`);
  return value;
};

const clip = (value: string, max: number) =>
  value.length <= max ? value : `${value.slice(0, max - 1)}…`;
const field = (label: string, value: string): MacActionPayloadField => ({ label, value });

/** The agent's stated reason for the card: one line, at most 300 characters. */
export const MAX_REASON_CHARS = 300;
export const cleanReason = (value: string | undefined): string | undefined => {
  const collapsed = value?.replace(/\s+/g, " ").trim();
  return collapsed === undefined || collapsed === "" ? undefined : clip(collapsed, MAX_REASON_CHARS);
};

/**
 * A `mailto:` link keeps only `subject` and `body`: other parameters (cc, bcc, from, ...) could
 * redirect the mail, and `attach` could send a file off the Mac. Returns the link to open.
 */
export const sanitizeMailto = (parsed: URL): string => {
  const kept: Array<string> = [];
  for (const pair of parsed.search.replace(/^\?/, "").split("&")) {
    if (pair === "") continue;
    const rawKey = pair.split("=", 1)[0] ?? "";
    let key = rawKey;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, " "));
    } catch {
      // Keep the raw key; it matches nothing below and is dropped.
    }
    key = key.trim().toLowerCase();
    if (key === "attach" || key === "attachment") {
      return invalid("mailto links with an attach parameter are not allowed.");
    }
    if (key === "subject") {
      const value = pair.slice(rawKey.length + 1);
      if (/%0[da]|[\r\n]/i.test(value)) {
        return invalid("mailto subjects must not contain line breaks.");
      }
    }
    if (key === "subject" || key === "body") kept.push(pair);
  }
  return `mailto:${parsed.pathname}${kept.length > 0 ? `?${kept.join("&")}` : ""}`;
};

const osascript = (
  script: ReadonlyArray<string>,
  args: ReadonlyArray<string>,
  language: "AppleScript" | "JavaScript" = "AppleScript",
): ReadonlyArray<string> => [
  ...(language === "JavaScript" ? ["-l", "JavaScript"] : []),
  ...script.flatMap((line) => ["-e", line]),
  "--",
  ...args,
];

/** `~` and `~/x` mean the home folder; anything else must already be absolute. */
export const expandPath = (value: string): string => {
  if (value === "~") return homedir();
  if (value.startsWith("~/")) return `${homedir()}${value.slice(1)}`;
  return value;
};

export const SCRIPTS = {
  openUrl: [
    "on run argv",
    "set theUrl to item 1 of argv",
    "open location theUrl",
    'return "Opened " & theUrl',
    "end run",
  ],
  revealInFinder: [
    "on run argv",
    "set thePath to item 1 of argv",
    'tell application "Finder"',
    "reveal (POSIX file thePath as alias)",
    "activate",
    "end tell",
    'return "Revealed " & thePath',
    "end run",
  ],
  clipboardGet: ["return (the clipboard as text)"],
  clipboardSet: [
    "on run argv",
    "set the clipboard to (item 1 of argv)",
    'return "Clipboard set (" & (count of (item 1 of argv)) & " characters)"',
    "end run",
  ],
  frontmostApp: [
    'tell application "System Events"',
    "set frontProcess to first application process whose frontmost is true",
    "set appName to name of frontProcess",
    'set windowTitle to ""',
    "try",
    "set windowTitle to name of front window of frontProcess",
    "end try",
    "end tell",
    'return "App: " & appName & linefeed & "Window: " & windowTitle',
  ],
  finderSelection: [
    'tell application "Finder"',
    "set selectedItems to (selection as alias list)",
    "end tell",
    'set output to ""',
    "repeat with selectedItem in selectedItems",
    "set output to output & POSIX path of selectedItem & linefeed",
    "end repeat",
    "return output",
  ],
  notify: [
    "on run argv",
    "display notification (item 2 of argv) with title (item 1 of argv)",
    'return "Notification shown"',
    "end run",
  ],
} as const;

/**
 * Opening an app that is not installed makes AppleScript ask where it is and wait for an answer,
 * so the app is looked up first. JavaScript for Automation does that lookup through NSWorkspace.
 */
export const OPEN_APP_JXA = [
  'ObjC.import("AppKit");',
  "function run(argv) {",
  "  const name = argv[0];",
  "  const path = ObjC.unwrap($.NSWorkspace.sharedWorkspace.fullPathForApplication(name));",
  '  if (!path) throw new Error("APP_NOT_FOUND: " + name);',
  "  Application(name).activate();",
  '  return "Opened " + name;',
  "}",
] as const;

/**
 * JavaScript for Automation, because the app name is a parameter: AppleScript would need the
 * app's terminology at compile time, and an app that is not installed makes macOS ask where it
 * is. The running check reads NSWorkspace, so it neither needs Automation permission nor
 * launches the app (sending an Apple event to a closed app would).
 */
export const MEDIA_CONTROL_JXA = [
  'ObjC.import("AppKit");',
  "function run(argv) {",
  "  const name = argv[0];",
  "  const command = argv[1];",
  "  const running = $.NSWorkspace.sharedWorkspace.runningApplications;",
  "  let isRunning = false;",
  "  for (let i = 0; i < running.count; i++) {",
  "    if (ObjC.unwrap(running.objectAtIndex(i).localizedName) === name) { isRunning = true; break; }",
  "  }",
  '  if (!isRunning) throw new Error("APP_NOT_RUNNING: " + name);',
  "  const app = Application(name);",
  '  if (command === "play") app.play();',
  '  else if (command === "pause") app.pause();',
  '  else if (command === "playpause") app.playpause();',
  '  else if (command === "next") app.nextTrack();',
  '  else if (command === "previous") app.previousTrack();',
  '  else throw new Error("Unknown command " + command);',
  '  return name + ": " + command;',
  "}",
] as const;

const oneOf = <const T extends ReadonlyArray<string>>(
  value: unknown,
  allowed: T,
  field: string,
): T[number] =>
  typeof value === "string" && (allowed as ReadonlyArray<string>).includes(value)
    ? (value as T[number])
    : invalid(`${field} must be one of: ${allowed.join(", ")}.`);

type Params = Readonly<Record<string, unknown>>;

/** Validates `params` and builds the plan for a built-in action. Throws `MacActionInvalid`. */
export const planBuiltin = (id: MacActionBuiltinId, params: Params): MacActionPlan => {
  switch (id) {
    case "open_app": {
      const name = text(params.name, "name");
      return {
        kind: "osascript",
        label: "Open app",
        payload: [field("App", name)],
        isRawScript: false,
        args: osascript(OPEN_APP_JXA, [name], "JavaScript"),
      };
    }
    case "open_url": {
      const raw = text(params.url, "url").trim();
      let parsed: URL;
      try {
        parsed = new URL(raw);
      } catch {
        return invalid("url is not a valid URL.");
      }
      if (!(MAC_URL_SCHEMES as ReadonlyArray<string>).includes(parsed.protocol)) {
        return invalid("Only http, https and mailto links can be opened.");
      }
      // What is shown is what is opened: the parsed form, with mailto reduced to subject and body.
      const href = parsed.protocol === "mailto:" ? sanitizeMailto(parsed) : parsed.href;
      return {
        kind: "osascript",
        label: "Open URL",
        payload: [field("URL", href)],
        isRawScript: false,
        args: osascript(SCRIPTS.openUrl, [href]),
      };
    }
    case "reveal_in_finder": {
      const path = expandPath(text(params.path, "path"));
      if (!path.startsWith("/")) return invalid("path must be absolute, or start with ~/.");
      return {
        kind: "osascript",
        label: "Reveal in Finder",
        payload: [field("Path", path)],
        isRawScript: false,
        args: osascript(SCRIPTS.revealInFinder, [path]),
      };
    }
    case "clipboard_get":
      return {
        kind: "osascript",
        label: "Read the clipboard",
        payload: [],
        isRawScript: false,
        args: osascript(SCRIPTS.clipboardGet, []),
      };
    case "clipboard_set": {
      const value = text(params.text, "text", { allowEmpty: true });
      return {
        kind: "osascript",
        label: "Set the clipboard",
        payload: [field("Text", value)],
        isRawScript: false,
        args: osascript(SCRIPTS.clipboardSet, [value]),
      };
    }
    case "frontmost_app":
      return {
        kind: "osascript",
        label: "Read the frontmost app",
        payload: [],
        isRawScript: false,
        args: osascript(SCRIPTS.frontmostApp, []),
      };
    case "finder_selection":
      return {
        kind: "osascript",
        label: "Read the Finder selection",
        payload: [],
        isRawScript: false,
        args: osascript(SCRIPTS.finderSelection, []),
      };
    case "media_control": {
      const app = oneOf(params.app, MAC_MEDIA_APPS, "app");
      const command = oneOf(params.command, MAC_MEDIA_COMMANDS, "command");
      return {
        kind: "osascript",
        label: "Control media",
        payload: [field("App", app), field("Command", command)],
        isRawScript: false,
        args: osascript(MEDIA_CONTROL_JXA, [app, command], "JavaScript"),
      };
    }
    case "notify": {
      const title = text(params.title, "title");
      const body = text(params.body, "body", { allowEmpty: true });
      return {
        kind: "osascript",
        label: "Show a notification",
        payload: [field("Title", title), field("Body", body)],
        isRawScript: false,
        args: osascript(SCRIPTS.notify, [title, body]),
      };
    }
  }
};

export const planAppleScript = (params: Params): MacActionPlan => {
  const script = text(params.script, "script");
  return {
    kind: "osascript",
    label: "Run AppleScript",
    // The user approves exactly this text.
    payload: [field("Script", script)],
    isRawScript: true,
    args: ["-e", script],
  };
};

export const planShortcutRun = (config: MacActionsSettings, params: Params): MacActionPlan => {
  const name = text(params.name, "name");
  // Exact match: a lookalike name is a different shortcut.
  if (!config.shortcuts.includes(name)) {
    return invalid(
      `"${clip(name, 80)}" is not one of the Shortcuts the user enabled. Call mac_shortcuts_list to see which can be run.`,
    );
  }
  const input =
    params.input === undefined ? undefined : text(params.input, "input", { allowEmpty: true });
  return {
    kind: "shortcut-run",
    label: "Run Shortcut",
    payload: [field("Shortcut", name), ...(input === undefined ? [] : [field("Input", input)])],
    isRawScript: false,
    name,
    input,
  };
};

export const planShortcutList = (config: MacActionsSettings): MacActionPlan => ({
  kind: "shortcut-list",
  label: "List enabled Shortcuts",
  payload: [],
  isRawScript: false,
  names: config.shortcuts,
});

// ---------------------------------------------------------------- errors

export const AUTOMATION_DENIED_MESSAGE =
  "macOS blocked this: Notchbee is not allowed to control that app. Ask the user to allow Notchbee in System Settings → Privacy & Security → Automation, then try again.";

/** Turns what a failed `osascript` or `shortcuts` said into one clear sentence. */
export const mapProcessFailure = (
  tool: "osascript" | "shortcuts",
  stderr: string,
  exitCode: number | null,
): string => {
  const message = stderr.trim();
  if (/-1743\b|not authorized to send apple events/i.test(message)) {
    return AUTOMATION_DENIED_MESSAGE;
  }
  if (/-25211|assistive access|not allowed assistive/i.test(message)) {
    return "macOS blocked this: Notchbee needs Accessibility access. Ask the user to allow Notchbee in System Settings → Privacy & Security → Accessibility, then try again.";
  }
  const notFound = /APP_NOT_FOUND:\s*([^\n(]+)/.exec(message);
  if (notFound) {
    return `${notFound[1]!.trim()} was not found on this Mac. Check the name and try again.`;
  }
  const notRunning = /APP_NOT_RUNNING:\s*([^\n(]+)/.exec(message);
  if (notRunning) return `${notRunning[1]!.trim()} is not running. Open it first, then try again.`;
  if (/\(-600\)|isn.t running|application isn.t running/i.test(message)) {
    return "That app is not running. Open it first, then try again.";
  }
  if (
    /-10814|can.t get application|can.t find app|application can.t be found|unable to find application/i.test(
      message,
    )
  ) {
    return "That app was not found on this Mac. Check the name and try again.";
  }
  if (/into type alias|can.t get alias|-43\b/i.test(message)) {
    return "That file or folder was not found.";
  }
  if (/-1700|can.t make .* into type (text|string|Unicode)/i.test(message)) {
    return "The clipboard does not hold text.";
  }
  if (/-128\b|user canceled/i.test(message)) return "The action was cancelled.";
  if (tool === "shortcuts" && /couldn.t find shortcut|no shortcut/i.test(message)) {
    return "That Shortcut was not found in the Shortcuts app. Check that it still exists and is named exactly as enabled.";
  }
  const detail = message === "" ? `exit code ${exitCode ?? "unknown"}` : clip(message, 400);
  return `The action failed: ${detail}`;
};

export const TIMEOUT_MESSAGE =
  "The action did not finish within 30 seconds and was stopped. If a macOS permission dialog is waiting, ask the user to answer it and try again.";
