import type { Metadata } from "next";
import { DocHeader, H2, List, Note, P, PageNav, Strong, Ui } from "@/components/docs/prose";

export const metadata: Metadata = { title: "Mac actions" };

export default function MacActions() {
  return (
    <article>
      <DocHeader
        eyebrow="Agents"
        title="Mac actions"
        lead="Agents in Notchbee can ask to do things on your Mac beyond the code: open a link, draft an email, run a Shortcut. Each one waits for your approval in the notch."
      />

      <H2>What agents can ask for</H2>
      <List>
        <li>Open an app or a link.</li>
        <li>Draft an email in Gmail or Mail.</li>
        <li>Read or set the clipboard.</li>
        <li>Reveal a file in Finder, or see what’s selected in Finder and which app is in front.</li>
        <li>Control Music or Spotify.</li>
        <li>Show a notification.</li>
        <li>Run a Shortcut you’ve allowed.</li>
      </List>

      <H2>You approve every one</H2>
      <P>
        The approval card shows exactly what will run, and nothing happens until you approve it. <Strong>There is no “always allow”.</Strong>
      </P>

      <H2>Choose what’s available</H2>
      <P>
        Turn actions on or off one by one, and pick which Shortcuts agents may run, in <Ui>Settings → Actions</Ui>. Raw AppleScript is off
        by default. When you turn it on, you must scroll an agent’s script to the end before you can approve it.
      </P>

      <H2>macOS permissions</H2>
      <P>
        The first time an action controls another app, macOS asks whether Notchbee may. If you said no, allow it in{" "}
        <Ui>System Settings → Privacy &amp; Security → Automation</Ui>; <Ui>Settings → Actions</Ui> has a button that opens it.
      </P>
      <Note tone="warn">
        Notchbee is ad-hoc signed, so macOS may ask again after an update.
      </Note>

      <H2>Helpers and subagents</H2>
      <P>
        Claude’s built-in Task and Agent subagents become Notchbee sessions, so you can open and message them. To keep the provider’s own,
        choose <Ui>Provider’s own (Claude/Codex built-in)</Ui> under <Ui>Settings → Actions → Subagents</Ui>.
      </P>

      <PageNav href="/docs/mac-actions" />
    </article>
  );
}
