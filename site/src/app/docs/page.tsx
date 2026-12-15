import type { Metadata } from "next";
import { A, DocHeader, H2, Kbd, List, Note, P, PageNav, Step, Steps, Strong, Ui } from "@/components/docs/prose";
import { DOWNLOAD_URL, GITHUB_URL } from "@/components/site/site-links";

export const metadata: Metadata = { title: "Getting started" };

export default function GettingStarted() {
  return (
    <article>
      <DocHeader
        eyebrow="Start here"
        title="Getting started"
        lead="Notchbee puts your coding agents in your MacBook’s notch. Install it, connect an agent, and start a session in a few minutes."
      />

      <H2>What you need</H2>
      <List>
        <li>A Mac with Apple Silicon and a notch in the menu bar.</li>
        <li>macOS 26 or later.</li>
        <li>At least one agent: the Codex CLI, or a Claude or Cursor account. Notchbee also works with OpenCode and with agents that speak the Agent Client Protocol, such as Grok, Kiro and Pi.</li>
      </List>

      <H2>Install</H2>
      <Steps>
        <Step title="Download">
          <P>
            Get the latest <A href={DOWNLOAD_URL}>Notchbee.dmg</A>, open it and drag <Ui>Notchbee</Ui> to <Ui>Applications</Ui>.
          </P>
        </Step>
        <Step title="Open it the first time">
          <P>
            Builds are not notarized by Apple yet. If macOS blocks the first launch, open <Ui>System Settings → Privacy &amp; Security</Ui> and
            click <Ui>Open Anyway</Ui>. You only need to do this once.
          </P>
        </Step>
        <Step title="Connect an agent">
          <P>
            Hover over the notch to open it, then open <Ui>Settings → Providers</Ui> and connect the agents you use. The Claude and Cursor SDKs
            are downloaded only after you review and accept their terms.
          </P>
        </Step>
        <Step title="Start a session">
          <P>
            Open the <Ui>New</Ui> tab, pick a project (or <Ui>Open folder…</Ui>), a provider and a model, type what you want and press{" "}
            <Kbd>↵</Kbd>. The notch glows while the agent works, turns amber when it needs you, and green when it’s done.
          </P>
        </Step>
      </Steps>

      <Note title="Already running agents in a terminal?">
        Notchbee 1.3 can show the Claude Code and Codex sessions you start yourself, and answer their approvals from the notch. See{" "}
        <A href="/docs/outside-agents">Terminal agents</A>.
      </Note>

      <H2>Where to go next</H2>
      <List>
        <li><A href="/docs/using-the-notch">Using the notch</A>: sessions, approvals, voice and shortcuts.</li>
        <li><A href="/docs/outside-agents">Terminal agents</A>: bring the Claude Code and Codex sessions you run yourself.</li>
        <li><A href="/docs/mcp">Notch tools</A>: let any MCP agent post progress, notify you and ask you questions.</li>
        <li><A href="/docs/tags">Session tags</A>: group sessions by client, project or anything you like.</li>
      </List>

      <H2>Updates</H2>
      <P>
        Notchbee checks for updates and installs them for you. Release notes for every version are on{" "}
        <A href={`${GITHUB_URL}/releases`}>GitHub</A>. <Strong>Notchbee sends no telemetry</Strong>: see{" "}
        <A href="/docs/privacy">Privacy and security</A>.
      </P>

      <PageNav href="/docs" />
    </article>
  );
}
