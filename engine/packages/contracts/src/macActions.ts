import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** Built-in Mac actions an agent can ask for, one fixed script each. */
export const MAC_ACTION_BUILTIN_IDS = [
  "open_app",
  "open_url",
  "reveal_in_finder",
  "clipboard_get",
  "clipboard_set",
  "frontmost_app",
  "finder_selection",
  "media_control",
  "notify",
] as const;
export type MacActionBuiltinId = (typeof MAC_ACTION_BUILTIN_IDS)[number];

const allBuiltinsEnabled = (): Record<string, boolean> =>
  Object.fromEntries(MAC_ACTION_BUILTIN_IDS.map((id) => [id, true]));

/**
 * What agents may do on this Mac. Every call still waits for the user's approval; these
 * switches only decide which tools exist. A builtin missing from `builtins` is enabled.
 */
export const MacActionsSettings = Schema.Struct({
  enabled: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  builtins: Schema.Record(Schema.String, Schema.Boolean).pipe(
    Schema.withDecodingDefault(Effect.succeed(allBuiltinsEnabled())),
  ),
  /** Names of the Shortcuts the user allows agents to list and run. */
  shortcuts: Schema.Array(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  /** Off by default: lets an agent run any AppleScript it writes, after approval. */
  rawAppleScript: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
});
export type MacActionsSettings = typeof MacActionsSettings.Type;

export const MacActionsSettingsPatch = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  builtins: Schema.optionalKey(Schema.Record(Schema.String, Schema.Boolean)),
  shortcuts: Schema.optionalKey(Schema.Array(Schema.String)),
  rawAppleScript: Schema.optionalKey(Schema.Boolean),
});

export const DEFAULT_MAC_ACTIONS_SETTINGS: MacActionsSettings = Schema.decodeSync(
  MacActionsSettings,
)({});

/** One labelled value of what a Mac action will run. */
export const MacActionPayloadField = Schema.Struct({
  label: Schema.String,
  /** Verbatim: the exact script, text, input, URL or path. */
  value: Schema.String,
});
export type MacActionPayloadField = typeof MacActionPayloadField.Type;

/**
 * What an approval card shows for a Mac action. Carried on the `approval_request` turn item as
 * `macAction`; its presence marks the request as a Mac action (not an MCP elicitation).
 */
export const MacActionApprovalCard = Schema.Struct({
  /** Short action name, such as "Open URL". */
  label: Schema.String,
  /** The exact payload that will run. Empty for actions with no parameters. */
  payload: Schema.Array(MacActionPayloadField),
  /** The agent's stated reason: one line, at most 300 characters. Not part of the payload. */
  reason: Schema.optional(Schema.String),
  /** True for raw AppleScript: the app must not offer banner or keyboard quick-approval. */
  isRawScript: Schema.Boolean,
});
export type MacActionApprovalCard = typeof MacActionApprovalCard.Type;
