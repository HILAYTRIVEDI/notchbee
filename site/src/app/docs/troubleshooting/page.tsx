import type { Metadata } from "next";
import type { ReactNode } from "react";
import { A, Code, CodeBlock, DocHeader, H2, P, PageNav, Ui } from "@/components/docs/prose";
import { HELPER } from "@/components/docs/pages";
import { GITHUB_URL } from "@/components/site/site-links";

export const metadata: Metadata = { title: "Troubleshooting" };

const Fix = ({ q, children }: { q: string; children: ReactNode }) => (
  <details className="group mt-3 rounded-2xl border border-hairline bg-white px-5 py-4 open:shadow-[0_20px_40px_-34px_rgba(10,12,20,0.4)]">
    <summary className="cursor-pointer list-none text-[16px] font-medium tracking-[-0.015em] text-ink marker:hidden">
      <span className="mr-2 inline-block text-mist transition group-open:rotate-90">›</span>
      {q}
    </summary>
    <div className="pl-5 [&>*:first-child]:mt-2">{children}</div>
  </details>
);

export default function Troubleshooting() {
  return (
    <article>
      <DocHeader eyebrow="Reference" title="Troubleshooting" lead="Quick fixes for the things that come up most." />

      <H2>Installing</H2>
      <Fix q="macOS says Notchbee can’t be opened">
        <P>
          Builds aren’t notarized yet. Open <Ui>System Settings → Privacy &amp; Security</Ui> and click <Ui>Open Anyway</Ui> next to the
          message about Notchbee.
        </P>
      </Fix>
      <Fix q="macOS keeps asking for Automation permission">
        <P>
          Notchbee is ad-hoc signed, so macOS may ask again after an update. Allow it in <Ui>System Settings → Privacy &amp; Security →
          Automation</Ui>.
        </P>
      </Fix>

      <H2>Terminal agents</H2>
      <Fix q="My terminal sessions don’t show up">
        <P>
          Check <Ui>Settings → Outside agents</Ui>: <Ui>Show outside agents in the notch</Ui> should be on, and your agent connected. Only
          sessions started after connecting appear, so start a new one. Codex asks you to trust new hooks when it next starts; accept them.
        </P>
      </Fix>
      <Fix q="They stopped showing up after I moved the app">
        <P>The hooks point at the app’s old path. Click <Ui>Connect</Ui> again, or run:</P>
        <CodeBlock>{`${HELPER} setup claude-code`}</CodeBlock>
      </Fix>
      <Fix q="The agent asked in the terminal instead of the notch">
        <P>
          That’s the fallback: if Notchbee isn’t running, or nobody answers within about ten minutes, the agent asks in its own window as
          usual. Nothing is lost.
        </P>
      </Fix>
      <Fix q="I want to remove the hooks">
        <P>Click <Ui>Disconnect</Ui> in <Ui>Settings → Outside agents</Ui>, or run:</P>
        <CodeBlock>{`${HELPER} setup claude-code --remove`}</CodeBlock>
        <P>A copy of your settings from before Notchbee changed them is saved next to them as <Code>.notchbee-backup</Code>.</P>
      </Fix>

      <H2>Notch tools</H2>
      <Fix q="notch_status shows up on the wrong session">
        <P>
          Updates land on the most recent outside session working in the same folder. Set <Code>NOTCHBEE_SESSION</Code> in the MCP server’s
          environment, or pass <Code>--session</Code> to <Code>notchbee status</Code>.
        </P>
      </Fix>
      <Fix q="The command says Notchbee is not running">
        <P>
          Open Notchbee, and check that <Ui>Show outside agents in the notch</Ui> is on: the socket the tools use only listens while it is.
        </P>
      </Fix>

      <H2>Still stuck?</H2>
      <P>
        Open an <A href={`${GITHUB_URL}/issues`}>issue on GitHub</A> with your macOS version, Notchbee version and what you saw.
      </P>

      <PageNav href="/docs/troubleshooting" />
    </article>
  );
}
