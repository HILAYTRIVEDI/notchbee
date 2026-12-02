import { afterEach, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { setEngineNativeDirectory } from "@t3tools/shared/engineNative";
import {
  getCurrentSubagentMode,
  setCurrentSubagentMode,
} from "@t3tools/provider-core/server/orchestrationInstructions";
import * as Effect from "effect/Effect";

setEngineNativeDirectory(fileURLToPath(new URL("../..", import.meta.url)));
const ServerSettings = await import("../serverSettings.ts");

afterEach(() => setCurrentSubagentMode("sessions"));

describe("subagent mode at load", () => {
  test("loading the settings layer publishes the stored mode, with no settings read first", async () => {
    setCurrentSubagentMode("sessions");
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          // Constructing the service is all that happens: no getSettings call.
          yield* ServerSettings.ServerSettingsService.pipe(
            Effect.provide(
              ServerSettings.ServerSettingsService.layerTest({ subagents: { mode: "provider" } }),
            ),
          );
        }),
      ),
    );
    expect(getCurrentSubagentMode()).toBe("provider");
  });
});
