import type { Metadata } from "next";
import { A, Code, DocHeader, H2, List, P, PageNav, Strong } from "@/components/docs/prose";
import { GITHUB_URL } from "@/components/site/site-links";

export const metadata: Metadata = { title: "Privacy and security" };

export default function Privacy() {
  return (
    <article>
      <DocHeader
        eyebrow="Reference"
        title="Privacy and security"
        lead="Notchbee is built on one rule: your work stays yours."
      />

      <H2>What stays on your Mac</H2>
      <List>
        <li><Strong>No telemetry, analytics or crash reporting.</Strong> The engine’s analytics were removed, and a build-time check stops them coming back.</li>
        <li>Chat history, usage summaries, tags and logs are stored only on your Mac.</li>
        <li>Dictation runs on-device.</li>
        <li>Every Mac action needs your approval, each time.</li>
      </List>
      <P>
        Your prompts go only to the provider you choose, under that provider’s own policies. The Claude and Cursor SDKs are downloaded only
        after you review their terms, verified against pinned hashes, and installed without running scripts.
      </P>

      <H2>The engine</H2>
      <P>
        Notchbee starts a private engine process on launch. It listens only on <Code>127.0.0.1</Code>, behind a one-time secret passed over
        a pipe and never written to disk.
      </P>

      <H2>Terminal agents and notch tools</H2>
      <P>
        Hooks, the MCP server and the <Code>notchbee</Code> command reach the app only through a Unix socket at{" "}
        <Code>~/Library/Application Support/Notchbee/agent.sock</Code>.
      </P>
      <List>
        <li>The folder is <Code>0700</Code> and the socket <Code>0600</Code>: only your user can open it.</li>
        <li>The app checks that every client runs as your user, and refuses a folder that others can write to.</li>
        <li>No network port is opened. Messages are capped at 1 MiB.</li>
        <li>Switch off <Strong>Show outside agents in the notch</Strong> to turn the bridge off.</li>
      </List>

      <H2>Read more</H2>
      <List>
        <li><A href={`${GITHUB_URL}/blob/master/PRIVACY.md`}>Privacy policy</A></li>
        <li><A href={`${GITHUB_URL}/blob/master/engine/NETWORK.md`}>Network inventory</A>: every host the engine can contact, and why.</li>
        <li><A href={`${GITHUB_URL}/blob/master/docs/outside-agents.md`}>Outside agents protocol</A></li>
        <li><A href={`${GITHUB_URL}/blob/master/SECURITY.md`}>Report a security issue</A></li>
      </List>

      <PageNav href="/docs/privacy" />
    </article>
  );
}
