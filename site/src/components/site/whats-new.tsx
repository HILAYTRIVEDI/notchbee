import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { DOCS_URL, RELEASE_URL, VERSION } from "./site-links";

const ITEMS = [
  { title: "Terminal agents", body: "Claude Code and Codex from your terminal, approved from the notch.", href: "/docs/outside-agents" },
  { title: "Notch tools over MCP", body: "Any agent can post progress, notify you or ask and wait.", href: "/docs/mcp" },
  { title: "Session tags", body: "Group sessions by client or project. Filter and clear a group at once.", href: "/docs/tags" },
];

/** A compact strip of what the latest release added, linking to its notes. */
export function WhatsNew() {
  return (
    <section aria-labelledby="whats-new" className="px-5 pt-6 pb-2 sm:pt-10">
      <div className="mx-auto max-w-5xl rounded-[22px] border border-hairline bg-surface px-5 py-5 shadow-[0_30px_60px_-45px_rgba(10,12,20,0.35)] sm:px-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="whats-new" className="font-heading text-[18px] font-semibold tracking-[-0.03em] text-ink">
            What’s new in {VERSION}
          </h2>
          <div className="flex items-center gap-4">
            <Link
              href={DOCS_URL}
              className="inline-flex items-center gap-1 text-[13.5px] tracking-[-0.01em] text-slate transition hover:text-ink"
            >
              Read the docs
              <ArrowRight className="size-3.5" />
            </Link>
            <a
              href={RELEASE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[13.5px] tracking-[-0.01em] text-slate transition hover:text-ink"
            >
              Release notes
              <ArrowUpRight className="size-3.5" />
            </a>
          </div>
        </div>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3 sm:gap-6">
          {ITEMS.map((item) => (
            <li key={item.title}>
              <Link href={item.href} className="group block">
                <p className="text-[15px] font-medium tracking-[-0.015em] text-ink transition group-hover:text-comet-a">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[14px] leading-snug tracking-[-0.01em] text-slate">{item.body}</p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
