import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/**
 * How agents start parallel or sub agents. `sessions`: through `delegate_task`, so each one is a
 * real child session the user can open and message. `provider`: the provider's own subagent tool.
 */
export const SubagentMode = Schema.Literals(["sessions", "provider"]);
export type SubagentMode = typeof SubagentMode.Type;

export const SubagentsSettings = Schema.Struct({
  mode: SubagentMode.pipe(Schema.withDecodingDefault(Effect.succeed("sessions" as const))),
});
export type SubagentsSettings = typeof SubagentsSettings.Type;

export const SubagentsSettingsPatch = Schema.Struct({
  mode: Schema.optionalKey(SubagentMode),
});

export const DEFAULT_SUBAGENTS_SETTINGS: SubagentsSettings = Schema.decodeSync(SubagentsSettings)(
  {},
);
