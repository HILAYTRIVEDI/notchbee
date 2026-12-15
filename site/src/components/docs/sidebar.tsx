"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { DOC_SECTIONS } from "./pages";

/** The docs' table of contents: a sticky column on wide screens, a scrolling row of links on narrow ones. */
export function DocsSidebar() {
  const pathname = usePathname();
  return (
    <nav aria-label="Docs" className="lg:sticky lg:top-28 lg:self-start">
      <div className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-2 lg:mx-0 lg:block lg:space-y-7 lg:overflow-visible lg:px-0">
        {DOC_SECTIONS.map((section) => (
          <div key={section.title} className="contents lg:block">
            <p className="hidden pb-2 text-[11.5px] font-semibold tracking-[0.08em] text-mist uppercase lg:block">{section.title}</p>
            <ul className="contents lg:block lg:space-y-0.5">
              {section.pages.map((page) => {
                const active = pathname === page.href;
                return (
                  <li key={page.href} className="shrink-0">
                    <Link
                      href={page.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-3 py-1.5 text-[14px] tracking-[-0.01em] whitespace-nowrap transition",
                        active ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(10,12,20,0.08)]" : "text-slate hover:text-ink",
                      )}
                    >
                      {page.title}
                      {page.isNew ? (
                        <span className="rounded-full bg-comet-a/10 px-1.5 py-px text-[10.5px] font-semibold text-comet-a">1.3</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
