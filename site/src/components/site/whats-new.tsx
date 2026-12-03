import { ArrowUpRight } from "lucide-react";
import { RELEASE_URL, VERSION } from "./site-links";

const ITEMS = [
  { title: "Parallel agents", body: "Open any helper and message it.", href: "#agents" },
  { title: "Mac actions", body: "Links, emails, Shortcuts. You approve each one.", href: "#mac" },
  { title: "Stays open", body: "Closes on a click outside, the chevron or Esc.", href: "#glance" },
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
        <ul className="mt-4 grid gap-4 sm:grid-cols-3 sm:gap-6">
          {ITEMS.map((item) => (
            <li key={item.title}>
              <a href={item.href} className="group block">
                <p className="text-[15px] font-medium tracking-[-0.015em] text-ink transition group-hover:text-comet-a">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[14px] leading-snug tracking-[-0.01em] text-slate">{item.body}</p>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
