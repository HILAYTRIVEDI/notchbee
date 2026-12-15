/** Every docs page, in reading order. The sidebar, and the previous and next links, come from this list. */
export const DOC_SECTIONS: { title: string; pages: { href: string; title: string; isNew?: boolean }[] }[] = [
  {
    title: "Start here",
    pages: [
      { href: "/docs", title: "Getting started" },
      { href: "/docs/using-the-notch", title: "Using the notch" },
    ],
  },
  {
    title: "Agents",
    pages: [
      { href: "/docs/outside-agents", title: "Terminal agents", isNew: true },
      { href: "/docs/mcp", title: "Notch tools (MCP)", isNew: true },
      { href: "/docs/cli", title: "Command line", isNew: true },
      { href: "/docs/mac-actions", title: "Mac actions" },
    ],
  },
  {
    title: "Organise",
    pages: [{ href: "/docs/tags", title: "Session tags", isNew: true }],
  },
  {
    title: "Reference",
    pages: [
      { href: "/docs/privacy", title: "Privacy and security" },
      { href: "/docs/troubleshooting", title: "Troubleshooting" },
    ],
  },
];

export const DOC_PAGES = DOC_SECTIONS.flatMap((section) => section.pages);

/** Where the command-line tool lives inside the app. */
export const HELPER = "/Applications/Notchbee.app/Contents/Helpers/notchbee";
