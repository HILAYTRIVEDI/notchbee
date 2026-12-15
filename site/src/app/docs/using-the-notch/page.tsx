import type { Metadata } from "next";
import { A, DocHeader, H2, Kbd, List, P, PageNav, Table, Ui, row } from "@/components/docs/prose";

export const metadata: Metadata = { title: "Using the notch" };

export default function UsingTheNotch() {
  return (
    <article>
      <DocHeader
        eyebrow="Start here"
        title="Using the notch"
        lead="Everything happens in the notch: watching sessions, answering them, starting new ones and talking to them."
      />

      <H2>Open and close it</H2>
      <P>
        Hover over the notch to open it. It stays open while you work in it, and a click outside it, the chevron or <Kbd>Esc</Kbd> tucks it
        away. Click anywhere on a session row to open that session.
      </P>

      <H2>Read it at a glance</H2>
      <P>Even closed, the notch tells you how your agents are doing:</P>
      <Table
        head={["You see", "It means"]}
        rows={[
          row("A soft glow under the notch", "An agent is working"),
          row("Amber, and a card that drops down", "An agent needs you: an approval or a question"),
          row("Green, and a done card", "An agent has finished"),
          row("A tag’s name, such as “Client A · Claude needs approval”", "Which group the session that needs you belongs to"),
        ]}
      />
      <P>System notifications tell you the same things when the notch is out of sight, even while another app is in full screen.</P>

      <H2>Approvals</H2>
      <P>
        When an agent wants to run a command, edit files or use a tool, the request drops from the notch with exactly what will run.
        Read it, then press <Kbd>⌘</Kbd> <Kbd>↵</Kbd> to approve or choose <Ui>Deny</Ui>. Questions from an agent show their options;
        press a number key to pick one.
      </P>

      <H2>Start and follow sessions</H2>
      <List>
        <li><Ui>New</Ui> starts a session in a scratch space or any project, with the provider, model, permission mode and tag chosen up front.</li>
        <li><Ui>Open folder…</Ui> turns any folder on your Mac into a project.</li>
        <li>Threads stream replies and fold the agent’s work (commands, files read and edited), plans, to-dos and diffs.</li>
        <li>You can switch models mid-thread and use the provider’s <code>/</code> commands and skills from the composer.</li>
        <li>Drop or paste files and screenshots into the composer to give the agent context.</li>
        <li>Helpers an agent starts appear as their own sessions; open any of them and message it directly.</li>
      </List>

      <H2>Workspace and usage</H2>
      <P>
        The workspace menu shows the branch and lets you switch branches, commit, push, pull, open a pull request or open the project in
        your editor. Provider quotas and spend show as small pills and on the <Ui>Usage</Ui> page, read from your own machine.
      </P>

      <H2>Voice</H2>
      <P>Dictation runs on your Mac with Core ML speech models, falling back to Apple Speech.</P>
      <Table
        head={["Shortcut", "What it does"]}
        rows={[
          row(<><Kbd>⌃</Kbd> <Kbd>⌘</Kbd> <Kbd>J</Kbd></>, "Dictate into any app"),
          row(<><Kbd>⇧</Kbd> <Kbd>⌃</Kbd> <Kbd>⌘</Kbd> <Kbd>J</Kbd></>, "Dictate, then clean up the text"),
          row(<><Kbd>⌥</Kbd> <Kbd>⌃</Kbd> <Kbd>⌘</Kbd> <Kbd>J</Kbd></>, "Agent-assisted dictation"),
          row(<>Hold <Kbd>⌃</Kbd> <Kbd>⌥</Kbd> <Kbd>⌘</Kbd> <Kbd>V</Kbd></>, "Tell an agent what to do"),
          row(<Kbd>↵</Kbd>, "While dictating in the composer: stop and send"),
        ]}
      />

      <H2>Keep going</H2>
      <P>
        Sessions you start in a terminal can live here too: see <A href="/docs/outside-agents">Terminal agents</A>. To keep a busy list
        in order, use <A href="/docs/tags">Session tags</A>.
      </P>

      <PageNav href="/docs/using-the-notch" />
    </article>
  );
}
