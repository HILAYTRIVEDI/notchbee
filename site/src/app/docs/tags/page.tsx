import type { Metadata } from "next";
import { A, Code, DocHeader, H2, List, Note, P, PageNav, Table, Ui, row } from "@/components/docs/prose";

export const metadata: Metadata = { title: "Session tags" };

export default function Tags() {
  return (
    <article>
      <DocHeader
        eyebrow="New in 1.3"
        title="Session tags"
        lead="Make your own tags, such as “Client A”, “Infra” or “Side project”, and the sessions list groups itself under them, showing what needs you first."
      />

      <H2>Tag a session</H2>
      <P>Each session can have one tag. Give it one from any of these places:</P>
      <List>
        <li>Right-click the session in the list and choose <Ui>Tag</Ui>.</li>
        <li>The <Ui>Tag</Ui> item in the thread’s menu.</li>
        <li>The <Ui>Tag</Ui> picker in the <Ui>New</Ui> tab, when you start the session.</li>
      </List>
      <P>
        Every <Ui>Tag</Ui> menu lists your tags with a check on the current one, then <Ui>No tag</Ui> and <Ui>New tag…</Ui>, so you can
        make a tag in the moment you need it. Tags work for terminal agents too.
      </P>

      <H2>Groups</H2>
      <P>
        Once you have tags, the sessions list shows a collapsible section per tag, in your tags’ order, with untagged sessions last. Inside
        a group, sessions waiting for you come first, then the most recent. Each header shows how many sessions it holds and what needs
        you, for example <Ui>needs you</Ui> or <Ui>running</Ui>.
      </P>
      <P>
        The closed notch names the tag too, so you know which client is waiting before you open it: <Ui>Client A · Claude needs
        approval</Ui>.
      </P>

      <H2>Show one tag</H2>
      <List>
        <li>Click a tag’s chip beside the search box to show only its sessions. Click <Ui>All</Ui> to see everything again.</li>
        <li>Or type <Code>#</Code> and the tag’s name in the search, for example <Code>#client</Code>.</li>
      </List>

      <H2>Act on a whole group</H2>
      <P>Open the <Ui>…</Ui> menu on a group’s header:</P>
      <Table
        head={["Item", "What it does"]}
        rows={[
          row(<Ui>Resolve All</Ui>, "Marks every open session in the group as resolved"),
          row(<Ui>Archive All</Ui>, "Archives the group’s Notchbee sessions (terminal sessions end on their own)"),
          row(<><Ui>Collapse</Ui> / <Ui>Expand</Ui></>, "Folds the group away, or opens it again"),
          row(<Ui>Show Only …</Ui>, "Same as clicking the tag’s chip"),
          row(<><Ui>Rename…</Ui>, <Ui>Color</Ui></>, "Changes the tag in place"),
        ]}
      />

      <H2>Manage tags</H2>
      <P>
        <Ui>Settings → Tags</Ui> creates, renames, recolours, reorders and deletes tags. There are eight colours, and names can be up to 32
        characters.
      </P>
      <Note>
        Deleting a tag only untags its sessions. The sessions themselves stay, under <Ui>Untagged</Ui>. Tags are stored on your Mac with the
        app’s other settings.
      </Note>

      <H2>Ideas</H2>
      <List>
        <li>One tag per client, so the notch tells you whose work is waiting.</li>
        <li>A tag for long-running jobs, collapsed until they need you.</li>
        <li>A “Review” tag for sessions to check before you push, cleared with <Ui>Resolve All</Ui>.</li>
      </List>
      <P>
        Tags pair well with <A href="/docs/outside-agents">terminal agents</A>: tag the sessions you start in each repository and the list
        stays tidy however many terminals you have open.
      </P>

      <PageNav href="/docs/tags" />
    </article>
  );
}
