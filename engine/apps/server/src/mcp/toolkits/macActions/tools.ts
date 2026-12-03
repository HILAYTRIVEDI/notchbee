import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import {
  MAC_APPLESCRIPT_TOOL,
  MAC_MEDIA_APPS,
  MAC_MEDIA_COMMANDS,
  MAC_SHORTCUT_RUN_TOOL,
  MAC_SHORTCUTS_LIST_TOOL,
} from "../../../macActions/MacActions.ts";
import * as MacActionRunner from "../../../macActions/MacActionRunner.ts";
import * as MacActionApproval from "../../../orchestration-v2/MacActionApproval.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  ServerSettings.ServerSettingsService,
  MacActionApproval.MacActionApprovalService,
  MacActionRunner.MacActionRunner,
];

const Result = Schema.Struct({
  output: Schema.String.annotate({ description: "What the action produced." }),
});

const ASKS = "The user approves each call in the notch; if they deny it, nothing runs.";

// An empty parameter struct serializes as `anyOf [object, array]`, which some providers reject
// and then drop every tool on the server with it, so every tool takes an optional reason.
const reason = Schema.optional(
  Schema.String.annotate({
    description: "Why you are doing this. Shown to the user on the approval card.",
  }),
);

const text = (description: string) => Schema.String.annotate({ description });

const mac = <const Name extends string, Fields extends Schema.Struct.Fields>(
  name: Name,
  config: {
    readonly title: string;
    readonly description: string;
    readonly fields: Fields;
    readonly destructive?: boolean;
  },
) =>
  Tool.make(name, {
    description: `${config.description} ${ASKS}`,
    parameters: Schema.Struct({ ...config.fields, reason }),
    success: Result,
    failure: OrchestratorMcpFailure,
    dependencies,
  })
    .annotate(Tool.Title, config.title)
    .annotate(Tool.Readonly, false)
    .annotate(Tool.Destructive, config.destructive === true)
    .annotate(Tool.Idempotent, false)
    .annotate(Tool.OpenWorld, true)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.macToolEnabledWhen(name));

export const MacActionsToolkit = Toolkit.make(
  mac(MAC_SHORTCUTS_LIST_TOOL, {
    title: "List Shortcuts",
    description: "List the Shortcuts the user enabled for agents. Only these can be run.",
    fields: {},
  }),
  mac(MAC_SHORTCUT_RUN_TOOL, {
    title: "Run Shortcut",
    description:
      "Run one of the user's enabled Shortcuts and return its text output. Names not listed by mac_shortcuts_list are refused.",
    fields: {
      name: text("Exact Shortcut name."),
      input: Schema.optional(text("Text input for the Shortcut.")),
    },
    destructive: true,
  }),
  mac("mac_open_app", {
    title: "Open app",
    description: "Open an app on the user's Mac and bring it forward.",
    fields: { name: text("App name, such as Safari.") },
  }),
  mac("mac_open_url", {
    title: "Open link",
    description: "Open an http, https or mailto link in the user's default app for it. Use for email drafts via a Gmail compose link or mailto: (subject and body only), and for opening sites or docs.",
    fields: { url: text("The link.") },
  }),
  mac("mac_reveal_in_finder", {
    title: "Reveal in Finder",
    description: "Show a file or folder in a Finder window.",
    fields: { path: text("Absolute path, or starting with ~/.") },
  }),
  mac("mac_clipboard_get", {
    title: "Read clipboard",
    description: "Read the text on the user's clipboard.",
    fields: {},
  }),
  mac("mac_clipboard_set", {
    title: "Set clipboard",
    description: "Replace the user's clipboard with text. Use to hand the user long text to paste, such as an email body that is too long for a link.",
    fields: { text: text("The text to put on the clipboard.") },
    destructive: true,
  }),
  mac("mac_frontmost_app", {
    title: "Frontmost app",
    description: "Get the name of the frontmost app and the title of its front window.",
    fields: {},
  }),
  mac("mac_finder_selection", {
    title: "Finder selection",
    description: "Get the POSIX paths of the files and folders selected in Finder.",
    fields: {},
  }),
  mac("mac_media_control", {
    title: "Control music",
    description: "Play, pause, skip or go back in Music or Spotify, which must already be running.",
    fields: {
      app: Schema.Literals(MAC_MEDIA_APPS).annotate({ description: "Which app." }),
      command: Schema.Literals(MAC_MEDIA_COMMANDS).annotate({ description: "What to do." }),
    },
  }),
  mac("mac_notify", {
    title: "Show notification",
    description: "Show a macOS notification.",
    fields: { title: text("Notification title."), body: text("Notification text.") },
  }),
  mac(MAC_APPLESCRIPT_TOOL, {
    title: "Run AppleScript",
    description:
      "Run AppleScript on the user's Mac and return its result. The user reads the whole script before approving. Prefer the other mac_ tools when one fits.",
    fields: { script: text("The AppleScript source.") },
    destructive: true,
  }),
);
