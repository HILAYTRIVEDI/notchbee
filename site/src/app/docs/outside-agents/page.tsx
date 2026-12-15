import type { Metadata } from "next";
import { A, Code, CodeBlock, DocHeader, H2, List, Note, P, PageNav, Step, Steps, Table, Ui, row } from "@/components/docs/prose";
import { HELPER } from "@/components/docs/pages";

export const metadata: Metadata = { title: "Terminal agents" };

export default function OutsideAgents() {
  return (
    <article>
      <DocHeader
        eyebrow="New in 1.3"
        title="Terminal agents"
        lead="Claude Code and Codex sessions you start in a terminal or an IDE show up in the notch beside Notchbee’s own. Follow them, and answer their approvals without switching windows."
      />

      <H2>How it works</H2>
      <P>
        Notchbee adds a few hooks to your agent’s settings. Each time the agent starts, reads a prompt, uses a tool or asks for permission,
        the hook tells Notchbee over a private socket on your Mac. Permission requests wait for your answer in the notch; everything else
        runs in the background and never slows the agent down.
      </P>
      <Note>
        Notchbee only watches these sessions: it can’t send them messages. To reply, use the terminal or IDE you started them in.
      </Note>

      <H2>Set up</H2>
      <Steps>
        <Step title="Open Settings → Outside agents">
          <P>Make sure <Ui>Show outside agents in the notch</Ui> is on.</P>
        </Step>
        <Step title="Click Connect next to Claude Code or Codex">
          <P>
            Notchbee adds its hooks to <Code>~/.claude/settings.json</Code> or <Code>~/.codex/hooks.json</Code> (or the files under{" "}
            <Code>CLAUDE_CONFIG_DIR</Code> and <Code>CODEX_HOME</Code>). Your other hooks stay as they are, and a{" "}
            <Code>.notchbee-backup</Code> copy is saved the first time.
          </P>
        </Step>
        <Step title="Start a new session">
          <P>
            Sessions you start after connecting show up in the notch. Codex asks you to review and trust the new hooks the next time it
            starts.
          </P>
        </Step>
      </Steps>

      <P>You can do the same from a terminal:</P>
      <CodeBlock>{`
${HELPER} setup claude-code
${HELPER} setup codex

# Undo
${HELPER} setup claude-code --remove
`}</CodeBlock>
      <Note tone="warn" title="Moved the app?">
        The hooks point at the app’s path. If you move Notchbee to another folder, click <Ui>Connect</Ui> again.
      </Note>

      <H2>What you see in the notch</H2>
      <Table
        head={["Hook", "In the notch"]}
        rows={[
          row(<><Code>SessionStart</Code>, <Code>UserPromptSubmit</Code></>, "A session row, titled from your first prompt"),
          row(<><Code>PreToolUse</Code>, <Code>PostToolUse</Code></>, "Tool rows in the session’s timeline"),
          row(<Code>PermissionRequest</Code>, "An approval card. Approve or decline, and the agent carries on"),
          row(<><Code>Notification</Code>, <Code>Stop</Code>, <Code>SessionEnd</Code></>, "Notices, the final reply, and the row going away"),
        ]}
      />

      <H2>When you don’t answer</H2>
      <List>
        <li>If Notchbee isn’t running, or you don’t answer within about ten minutes, the hook steps aside and the agent asks in its own window as usual.</li>
        <li>A session that goes quiet for 30 minutes is marked stopped, and after 12 hours it’s removed from the list.</li>
        <li>Switching off <Ui>Show outside agents in the notch</Ui> releases any waiting hooks, and agents fall back to their own prompts.</li>
      </List>

      <H2>Let agents talk back</H2>
      <P>
        Hooks show what an agent does. To let an agent post progress, send you a notification or ask you a question, add Notchbee’s MCP
        server too: see <A href="/docs/mcp">Notch tools</A>.
      </P>

      <PageNav href="/docs/outside-agents" />
    </article>
  );
}
