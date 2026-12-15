import type { Metadata } from "next";
import { A, Code, CodeBlock, DocHeader, H2, List, Note, P, PageNav, Table, row } from "@/components/docs/prose";
import { HELPER } from "@/components/docs/pages";

export const metadata: Metadata = { title: "Command line" };

export default function CommandLine() {
  return (
    <article>
      <DocHeader
        eyebrow="New in 1.3"
        title="Command line"
        lead="The app includes a small notchbee command. Use it in scripts, build steps and long-running jobs to post progress, notify you or ask you something in the notch."
      />

      <H2>Where it is</H2>
      <CodeBlock>{HELPER}</CodeBlock>
      <P>To type just <Code>notchbee</Code>, link it onto your path (optional):</P>
      <CodeBlock>{`sudo ln -s ${HELPER} /usr/local/bin/notchbee`}</CodeBlock>

      <H2>Commands</H2>
      <Table
        head={["Command", "What it does"]}
        rows={[
          row(<Code>notchbee status &lt;text&gt; [--session &lt;id&gt;]</Code>, "Shows a status line on a session in the notch"),
          row(<Code>notchbee notify &lt;title&gt; [&lt;body&gt;]</Code>, "Shows a Mac notification"),
          row(<Code>notchbee ask &lt;question&gt; [--option &lt;choice&gt;]… [--multi] [--header &lt;label&gt;]</Code>, "Asks in the notch, waits, and prints the answer"),
          row(<Code>notchbee setup &lt;claude-code|codex&gt; [--remove]</Code>, <>Adds or removes the <A href="/docs/outside-agents">terminal agent</A> hooks</>),
          row(<Code>notchbee mcp</Code>, <>Runs the <A href="/docs/mcp">notch tools</A> MCP server over stdio</>),
          row(<Code>notchbee hook &lt;claude-code|codex&gt;</Code>, "Used by the hooks themselves; you won’t need to run it"),
        ]}
      />

      <H2>Examples</H2>
      <CodeBlock>{`
notchbee status "Running the test suite"
notchbee notify "Build finished" "All 217 tests passed"
notchbee ask "Deploy to staging?" --option Yes --option "Not yet"
`}</CodeBlock>
      <P>Because <Code>ask</Code> prints the answer, a script can branch on it:</P>
      <CodeBlock title="deploy.sh">{`
answer=$(notchbee ask "Deploy to staging?" --option Yes --option "Not yet")
if [ "$answer" = "Yes" ]; then
  ./scripts/deploy staging
fi
`}</CodeBlock>

      <H2>Which session it updates</H2>
      <List>
        <li>Updates land on the agent session working in your current folder, or a parent of it.</li>
        <li>Pass <Code>--session &lt;id&gt;</Code> to <Code>status</Code>, or set <Code>NOTCHBEE_SESSION</Code>, to choose one yourself.</li>
      </List>

      <H2>Exit codes</H2>
      <Table
        head={["Code", "Meaning"]}
        rows={[
          row(<Code>0</Code>, "Done. For ask, the answer was printed"),
          row(<Code>1</Code>, "Notchbee isn’t running or isn’t listening for agents, or ask got no answer in time (10 minutes)"),
          row(<Code>2</Code>, "The command was used wrongly; the usage is printed"),
        ]}
      />
      <Note>
        The hooks are different: they never fail the agent. If Notchbee isn’t running, they print nothing and exit 0, so the agent carries
        on with its own prompts.
      </Note>

      <PageNav href="/docs/cli" />
    </article>
  );
}
