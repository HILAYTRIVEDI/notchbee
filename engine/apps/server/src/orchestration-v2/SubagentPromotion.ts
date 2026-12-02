import {
  PROMOTED_SUBAGENT_CONTEXT_TAG,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts";

const MAX_ENTRY_CHARS = 4_000;
const MAX_CONTEXT_CHARS = 24_000;
const MAX_TOOL_LINE_CHARS = 200;

const clip = (text: string, max: number): string => {
  const trimmed = text.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}...`;
};

const firstLine = (text: string): string =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0) ?? "";

/** `/root/surat_weather` becomes "Surat weather"; a real title is kept as it is. */
export function promotedSubagentTitle(nativeTitle: string): string {
  const line = firstLine(nativeTitle);
  if (!line.startsWith("/") || line.includes(" ")) return line.length > 0 ? line : "Subagent";
  const last = line.split("/").filter(Boolean).at(-1) ?? "";
  const spaced = last.replace(/[_-]+/g, " ").trim();
  if (spaced.length === 0) return "Subagent";
  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
}

/** One line for a tool step: what ran, never its output. */
function toolLine(item: OrchestrationV2TurnItem): string | null {
  switch (item.type) {
    case "command_execution":
      return `ran \`${clip(item.input, MAX_TOOL_LINE_CHARS)}\``;
    case "file_change":
      return `edited ${item.fileName}`;
    case "web_search":
    case "file_search": {
      const searched = item.type === "web_search" ? item.patterns : item.pattern ? [item.pattern] : [];
      if (searched !== undefined && searched.length > 0)
        return `searched ${clip(searched.join(", "), MAX_TOOL_LINE_CHARS)}`;
      return item.title === null || item.title.trim().length === 0
        ? item.type.replace("_", " ")
        : clip(item.title, MAX_TOOL_LINE_CHARS);
    }
    case "dynamic_tool":
      return item.title === null || item.title.trim().length === 0
        ? item.type.replace("_", " ")
        : clip(item.title, MAX_TOOL_LINE_CHARS);
    default:
      return null;
  }
}

export interface PromotionContextInput {
  readonly title: string;
  /** The task the parent gave the native agent. Codex leaves it empty. */
  readonly task: string;
  /** The native agent's final answer, when it finished. */
  readonly result: string | null;
  readonly items: ReadonlyArray<OrchestrationV2TurnItem>;
}

/**
 * Seeded history must not carry the block's own tags: the app strips the block up to the first
 * closing tag, so one inside the history would end it early and leak the rest into the chat.
 */
const escapeContextTags = (text: string): string =>
  text.replace(new RegExp(`<(/?)${PROMOTED_SUBAGENT_CONTEXT_TAG}>`, "gi"), "&lt;$1" + PROMOTED_SUBAGENT_CONTEXT_TAG + ">");

/** The native agent's history as plain text: its task, what it said and did, and its result. */
export function buildSubagentPromotionContext(input: PromotionContextInput): string {
  const lines: string[] = [];
  if (input.task.trim().length > 0) lines.push("Task:", clip(input.task, MAX_ENTRY_CHARS), "");
  const ordered = input.items.toSorted((left, right) => left.ordinal - right.ordinal);
  const steps: string[] = [];
  for (const item of ordered) {
    if (item.type === "user_message") {
      steps.push(`User: ${clip(item.text, MAX_ENTRY_CHARS)}`);
    } else if (item.type === "assistant_message") {
      if (item.text.trim().length > 0) steps.push(`Agent: ${clip(item.text, MAX_ENTRY_CHARS)}`);
    } else {
      const tool = toolLine(item);
      if (tool !== null) steps.push(`- ${tool}`);
    }
  }
  if (steps.length > 0) lines.push("Conversation so far:", ...steps, "");
  const lastAgentText = [...ordered]
    .reverse()
    .find((item) => item.type === "assistant_message" && item.text.trim().length > 0);
  const result = input.result?.trim() ?? "";
  // The result usually repeats the last agent message; keep it only when it adds something.
  if (
    result.length > 0 &&
    !(lastAgentText?.type === "assistant_message" && lastAgentText.text.trim() === result)
  ) {
    lines.push("Final result:", clip(result, MAX_ENTRY_CHARS), "");
  }
  const body = lines.join("\n").trim();
  const bounded =
    body.length <= MAX_CONTEXT_CHARS
      ? body
      : `${body.slice(0, MAX_CONTEXT_CHARS / 3)}\n...\n${body.slice(-((MAX_CONTEXT_CHARS * 2) / 3))}`;
  const tag = PROMOTED_SUBAGENT_CONTEXT_TAG;
  const safeBody = escapeContextTags(bounded);
  const safeTitle = escapeContextTags(input.title);
  return [
    `<${tag}>`,
    `You are "${safeTitle}", a subagent the user is now talking to directly. You started as a`,
    "subagent of another session and worked on the task below. Continue from this history. The",
    "user's message follows this block.",
    "",
    safeBody.length > 0 ? safeBody : "(No history was recorded for this agent.)",
    `</${tag}>`,
  ].join("\n");
}

/** The first message of a promoted session: the history block, then what the user typed. */
export function withPromotionContext(context: string, userText: string): string {
  return `${context}\n\n${userText}`;
}
