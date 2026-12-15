import type { Metadata } from "next";
import { A, Code, CodeBlock, DocHeader, H2, H3, List, Note, P, PageNav, Table, Ui, row } from "@/components/docs/prose";
import { HELPER } from "@/components/docs/pages";

export const metadata: Metadata = { title: "Notch tools (MCP)" };

export default function NotchTools() {
  return (
    <article>
      <DocHeader
        eyebrow="New in 1.3"
        title="Notch tools (MCP)"
        lead="Add Notchbee’s MCP server to Claude Code, Codex or any MCP client, and your agent gets three tools: post progress to the notch, send a Mac notification, and ask you a question and wait for the answer."
      />

      <H2>Add the server</H2>
      <P>
        <Ui>Settings → Outside agents</Ui> has these commands ready to copy, with the right path for where your app is installed. Run the
        one for your agent once.
      </P>
      <H3>Claude Code</H3>
      <CodeBlock>{`claude mcp add --scope user notchbee -- ${HELPER} mcp`}</CodeBlock>
      <H3>Codex</H3>
      <CodeBlock>{`codex mcp add notchbee -- ${HELPER} mcp`}</CodeBlock>
      <H3>Any other MCP client</H3>
      <P>Add a stdio server whose command is:</P>
      <CodeBlock title="Command">{`${HELPER} mcp`}</CodeBlock>
      <CodeBlock title="mcp.json (for clients that use one)">{`
{
  "mcpServers": {
    "notchbee": {
      "command": "${HELPER}",
      "args": ["mcp"]
    }
  }
}
`}</CodeBlock>

      <H2>The tools</H2>
      <Table
        head={["Tool", "What it does"]}
        rows={[
          row(<Code>notch_status</Code>, <>Shows a short progress line on the session in the notch. Takes <Code>text</Code>.</>),
          row(<Code>notch_notify</Code>, <>Sends a Mac notification. Takes <Code>title</Code> and an optional <Code>body</Code>.</>),
          row(<Code>notch_ask</Code>, <>Asks you a question in the notch and waits up to 10 minutes. Returns your answer as text, one line per choice.</>),
        ]}
      />
      <P>
        <Code>notch_ask</Code> takes a <Code>question</Code>, and optionally:
      </P>
      <List>
        <li><Code>options</Code>: up to 12 short choices, as strings or as <Code>{"{ label, description }"}</Code>. Leave it out for a free-text answer.</li>
        <li><Code>header</Code>: a short label above the question.</li>
        <li><Code>multiSelect</Code>: let you pick more than one choice.</li>
        <li><Code>allowCustom</Code>: let you type your own answer besides the options. On unless set to false.</li>
      </List>

      <H3>An example</H3>
      <P>An agent that wants your call before deploying might send:</P>
      <CodeBlock title="notch_ask">{`
{
  "question": "Deploy to staging after the tests pass?",
  "options": ["Yes, after the tests", "Not yet"]
}
`}</CodeBlock>
      <P>
        The question drops from the notch. Pick an option (or press its number) and the agent gets back <Code>Yes, after the tests</Code>.
      </P>

      <H2>Tell your agent when to use them</H2>
      <P>
        Agents use tools when they think they’ll help. A line in your project’s instructions (<Code>CLAUDE.md</Code>,{" "}
        <Code>AGENTS.md</Code> or similar) makes it reliable. For example:
      </P>
      <CodeBlock title="CLAUDE.md">{`
- Post progress with notch_status when you start a long step.
- Use notch_notify when a long task finishes.
- When you need a decision from me, ask with notch_ask instead of stopping.
`}</CodeBlock>

      <H2>Which session an update lands on</H2>
      <P>
        The MCP server knows the folder it was started in, but not the agent’s session id. Its updates land on the most recent outside
        session working in that folder or a parent of it. To choose a session yourself, set <Code>NOTCHBEE_SESSION</Code> in the
        server’s environment.
      </P>
      <Note>
        Notch tools work on their own, but they’re best with <A href="/docs/outside-agents">terminal agents</A> connected, so the progress
        and questions appear on the session you’re already watching.
      </Note>

      <H2>Good to know</H2>
      <List>
        <li>If Notchbee isn’t running, the tools return an error the agent can read, and it carries on.</li>
        <li>Everything goes over a private socket on your Mac. No network port is opened. See <A href="/docs/privacy">Privacy and security</A>.</li>
        <li>The same three actions work from a shell: see <A href="/docs/cli">Command line</A>.</li>
      </List>

      <PageNav href="/docs/mcp" />
    </article>
  );
}
