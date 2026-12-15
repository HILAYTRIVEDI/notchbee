// The building blocks of a docs page, styled like the landing page: porcelain canvas, ink type, the black notch for code.
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";
import { DOC_PAGES } from "./pages";

export function DocHeader({ eyebrow, title, lead }: { eyebrow: string; title: string; lead: ReactNode }) {
  return (
    <header className="border-b border-hairline pb-8">
      <p className="text-[13px] font-medium tracking-[-0.005em] text-comet-a">{eyebrow}</p>
      <h1 className="mt-2 font-heading text-[clamp(2rem,4.5vw,2.9rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-ink">
        {title}
      </h1>
      <p className="mt-4 max-w-[40rem] text-[17.5px] leading-relaxed tracking-[-0.015em] text-slate">{lead}</p>
    </header>
  );
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function H2({ children, id }: { children: string; id?: string }) {
  const anchor = id ?? slug(children);
  return (
    <h2 id={anchor} className="group mt-12 scroll-mt-28 font-heading text-[24px] font-semibold tracking-[-0.035em] text-ink">
      <a href={`#${anchor}`} className="no-underline">
        {children}
        <span aria-hidden className="ml-2 text-mist opacity-0 transition group-hover:opacity-100">#</span>
      </a>
    </h2>
  );
}

export function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-8 text-[17px] font-semibold tracking-[-0.02em] text-ink">{children}</h3>;
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-[16px] leading-[1.7] tracking-[-0.01em] text-ink/80">{children}</p>;
}

export function List({ children, ordered = false }: { children: ReactNode; ordered?: boolean }) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={cn("mt-4 space-y-2 pl-5 text-[16px] leading-[1.65] tracking-[-0.01em] text-ink/80 marker:text-mist",
      ordered ? "list-decimal" : "list-disc")}>
      {children}
    </Tag>
  );
}

export function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}

/** A menu path or a setting's name, as it reads in the app. */
export function Ui({ children }: { children: ReactNode }) {
  return <span className="font-medium text-ink">{children}</span>;
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md border border-hairline bg-white px-1.5 py-0.5 font-mono text-[0.86em] text-ink">{children}</code>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-ink/12 bg-white px-1.5 py-px font-sans text-[0.85em] font-medium text-ink shadow-[0_1px_0_rgba(10,12,20,0.12)]">
      {children}
    </kbd>
  );
}

/** A block of shell or JSON on the notch's black, with a copy button. */
export function CodeBlock({ children, title }: { children: string; title?: string }) {
  const text = children.replace(/^\n/, "").replace(/\s+$/, "");
  return (
    <div className="mt-5 overflow-hidden rounded-2xl bg-notch shadow-[0_24px_50px_-30px_rgba(10,12,20,0.6)]">
      <div className="flex items-center justify-between border-b border-white/8 py-1.5 pr-2 pl-4">
        <span className="font-mono text-[12px] text-white/45">{title ?? "Terminal"}</span>
        <CopyButton text={text} />
      </div>
      <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[13.5px] leading-[1.7] text-white/90">
        <code>{text}</code>
      </pre>
    </div>
  );
}

/** One table row; a function call rather than an array literal, so its cells need no keys. */
export const row = (...cells: ReactNode[]) => cells;

export function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-2xl border border-hairline bg-white">
      <table className="w-full text-left text-[14.5px] tracking-[-0.01em]">
        <thead>
          <tr className="border-b border-hairline bg-paper/60">
            {head.map((cell, i) => (
              <th key={i} className="px-4 py-2.5 font-semibold text-ink">{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-hairline last:border-0">
              {row.map((cell, c) => (
                <td key={c} className="px-4 py-3 align-top leading-relaxed text-ink/80">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Note({ children, title, tone = "info" }: { children: ReactNode; title?: string; tone?: "info" | "warn" }) {
  return (
    <div className={cn("mt-6 rounded-2xl border px-5 py-4 text-[15px] leading-relaxed tracking-[-0.01em]",
      tone === "info" ? "border-comet-a/20 bg-comet-a/[0.05] text-ink/80" : "border-amber/30 bg-amber/[0.07] text-ink/80")}>
      {title ? <p className="mb-1 font-semibold text-ink">{title}</p> : null}
      {children}
    </div>
  );
}

/** Numbered steps with a rail, for setup guides. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className="mt-6 space-y-6 border-l border-hairline pl-7 [counter-reset:step]">{children}</ol>;
}

export function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="relative [counter-increment:step] before:absolute before:top-0 before:-left-[42px] before:flex before:size-7 before:items-center before:justify-center before:rounded-full before:bg-ink before:text-[13px] before:font-semibold before:text-white before:content-[counter(step)]">
      <p className="text-[16.5px] font-semibold tracking-[-0.02em] text-ink">{title}</p>
      <div className="[&>*:first-child]:mt-2">{children}</div>
    </li>
  );
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  const external = href.startsWith("http");
  const className = "font-medium text-comet-a underline-offset-2 hover:underline";
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={className}>{children}</a>
  ) : (
    <Link href={href} className={className}>{children}</Link>
  );
}

/** The previous and next pages, from the sidebar's order. */
export function PageNav({ href }: { href: string }) {
  const index = DOC_PAGES.findIndex((page) => page.href === href);
  const prev = DOC_PAGES[index - 1];
  const next = DOC_PAGES[index + 1];
  return (
    <nav aria-label="Pages" className="mt-16 grid gap-3 border-t border-hairline pt-8 sm:grid-cols-2">
      {prev ? (
        <Link href={prev.href} className="group rounded-2xl border border-hairline bg-white px-5 py-4 transition hover:border-ink/15">
          <span className="flex items-center gap-1.5 text-[13px] text-slate"><ArrowLeft className="size-3.5" /> Previous</span>
          <span className="mt-1 block text-[16px] font-medium tracking-[-0.015em] text-ink group-hover:text-comet-a">{prev.title}</span>
        </Link>
      ) : <span />}
      {next ? (
        <Link href={next.href} className="group rounded-2xl border border-hairline bg-white px-5 py-4 text-right transition hover:border-ink/15">
          <span className="flex items-center justify-end gap-1.5 text-[13px] text-slate">Next <ArrowRight className="size-3.5" /></span>
          <span className="mt-1 block text-[16px] font-medium tracking-[-0.015em] text-ink group-hover:text-comet-a">{next.title}</span>
        </Link>
      ) : null}
    </nav>
  );
}
