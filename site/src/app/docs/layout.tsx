import type { Metadata } from "next";
import { DocsSidebar } from "@/components/docs/sidebar";
import { Footer } from "@/components/site/closing";
import { NotchNav } from "@/components/site/notch-nav";

export const metadata: Metadata = {
  title: { template: "%s · Notchbee docs", default: "Notchbee docs" },
  description: "How to set up and use Notchbee: the notch, terminal agents, notch tools over MCP, the command line, tags and more.",
};

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <>
      <NotchNav />
      <div className="relative isolate flex-1 px-5 pt-28 pb-24 sm:pt-32">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(55%_60%_at_50%_0%,rgba(61,123,247,0.10)_0%,rgba(124,92,246,0.04)_45%,rgba(243,245,249,0)_100%)]"
        />
        <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
          <DocsSidebar />
          <main className="min-w-0 max-w-[46rem]">{children}</main>
        </div>
      </div>
      <Footer />
    </>
  );
}
