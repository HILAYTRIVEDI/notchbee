import * as Effect from "effect/Effect";

import { runMacAction } from "../../../macActions/MacActionExecutor.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import {
  MAC_APPLESCRIPT_TOOL,
  MAC_SHORTCUT_RUN_TOOL,
  MAC_SHORTCUTS_LIST_TOOL,
} from "../../../macActions/MacActions.ts";
import { MacActionsToolkit } from "./tools.ts";

const MAX_REASON_CHARS = 300;

/**
 * Every Mac action acts as the calling thread: the approval card lands on it. The handler
 * checks the settings itself on each call (`runMacAction`); the tool list only follows them.
 */
const handle = (tool: string) =>
  McpToolAccess.actsAsCaller((input: { readonly reason?: string | undefined }) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const { thread } = yield* McpInvocationContext.requireThreadScope(scope, tool);
      const { reason, ...params } = input;
      return yield* runMacAction({
        tool,
        params,
        threadId: thread.threadId,
        ...(reason === undefined || reason.trim() === ""
          ? {}
          : { reason: reason.trim().slice(0, MAX_REASON_CHARS) }),
      });
    }),
  );

export const layer = McpToolAccess.toLayer(MacActionsToolkit, {
  [MAC_SHORTCUTS_LIST_TOOL]: handle(MAC_SHORTCUTS_LIST_TOOL),
  [MAC_SHORTCUT_RUN_TOOL]: handle(MAC_SHORTCUT_RUN_TOOL),
  mac_open_app: handle("mac_open_app"),
  mac_open_url: handle("mac_open_url"),
  mac_reveal_in_finder: handle("mac_reveal_in_finder"),
  mac_clipboard_get: handle("mac_clipboard_get"),
  mac_clipboard_set: handle("mac_clipboard_set"),
  mac_frontmost_app: handle("mac_frontmost_app"),
  mac_finder_selection: handle("mac_finder_selection"),
  mac_media_control: handle("mac_media_control"),
  mac_notify: handle("mac_notify"),
  [MAC_APPLESCRIPT_TOOL]: handle(MAC_APPLESCRIPT_TOOL),
});
