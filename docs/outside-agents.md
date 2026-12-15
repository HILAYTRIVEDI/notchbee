# Outside agents

Claude Code and Codex sessions that you start in a terminal or an IDE can show up in the notch beside Notchbee's own. You see what they are doing, answer their permission requests in the notch, and they can post status lines, send notifications and ask you questions.

Notchbee only watches these sessions. It cannot send them messages: reply where you started them.

## Set up

Open **Settings → Outside agents**.

- **Hooks.** Click **Connect** next to Claude Code or Codex. Notchbee adds its hooks to `~/.claude/settings.json` or `~/.codex/hooks.json` (or the files under `CLAUDE_CONFIG_DIR` and `CODEX_HOME`). It keeps your other hooks and saves a `.notchbee-backup` copy the first time. New sessions pick the hooks up. Codex asks you to review and trust new hooks the next time it starts.
- **Notch tools (MCP).** Copy the command for your agent and run it once in a terminal. The agent then has `notch_status`, `notch_notify` and `notch_ask`.

From a terminal you can do the same thing:

```sh
/Applications/Notchbee.app/Contents/Helpers/notchbee setup claude-code     # or codex; add --remove to undo
claude mcp add --scope user notchbee -- /Applications/Notchbee.app/Contents/Helpers/notchbee mcp
```

If you move the app, connect again so the hooks point at the new path.

## What each hook does

| Hook | In the notch |
| --- | --- |
| `SessionStart`, `UserPromptSubmit` | A session row, titled from your first prompt |
| `PreToolUse`, `PostToolUse` | Tool rows in the session's timeline |
| `PermissionRequest` | An approval card. Approve or decline, and the agent carries on |
| `Notification`, `Stop`, `SessionEnd` | Notices, the final reply, and the row going away |

Only `PermissionRequest` waits for the notch. The other hooks run in the background, so they never slow the agent down. If Notchbee is not running, or you don't answer within about ten minutes, the hook exits silently and the agent shows its own prompt as usual. A session that goes quiet for 30 minutes is marked stopped, and after 12 hours it is removed.

## Notch tools

| Tool | Use |
| --- | --- |
| `notch_status { text }` | A short progress line on the session |
| `notch_notify { title, body? }` | A Mac notification |
| `notch_ask { question, options?, header?, multiSelect?, allowCustom? }` | A question card. Returns the answer as text, with one line per choice. Waits up to 10 minutes |

The MCP server knows its working folder but not the agent's session id. Its updates land on the most recent outside session working in that folder or a parent of it. Set `NOTCHBEE_SESSION` to choose a session yourself.

The same actions work from a shell:

```sh
notchbee status "Running the test suite"
notchbee notify "Build finished" "All 217 tests passed"
notchbee ask "Deploy to staging?" --option Yes --option "Not yet"
```

## Security

The app listens on a Unix socket at `~/Library/Application Support/Notchbee/agent.sock`. The folder is `0700` and the socket is `0600`. The app checks that every client runs as your user and refuses a folder that other users can write to. No network port is opened. Messages are capped at 1 MiB. `NOTCHBEE_SOCKET` overrides the path, which is useful for testing.

To turn the bridge off, switch off **Show outside agents in the notch**. Waiting hooks are released, and agents fall back to their own prompts.

## Protocol

One JSON object per line. A client sends one request, may read one reply, then closes.

```json
{"v":1,"source":"claude-code","kind":"hook","session":"…","cwd":"/path","payload":{…hook input…}}
{"v":1,"decision":"allow"}
```

`kind` is `hook`, `status` (`payload.text`), `notify` (`payload.title`, `payload.body`) or `ask` (the `notch_ask` fields). A reply can carry `decision` (`allow` or `deny`), `message`, `answer` or `error`. Any field it does not need is left out.
