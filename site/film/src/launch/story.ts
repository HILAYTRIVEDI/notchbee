// What happens when, in film seconds. The 3D opening (0–4 s) and the 2D chapters (4–24 s) share these, so the terminal
// on the laptop's screen carries straight on in the chapters. Beats sit on a 120 BPM grid (0.5 s) where they can, for the
// music that goes in later.
import { TERM, type Line, type Session } from "./kit";

export const LAUNCH = { fps: 30, width: 1920, height: 1080, seconds: 30 };
export const VERSION = "1.3.0";

export const T = {
  chaptersIn: 3.75,
  chaptersOut: 23.6,
  endIn: 24.0,
  endCard: 27.3,

  // 1. "You started it in the terminal."
  bash: 4.9,
  prompt: 5.6,
  wingsAmber: 5.8,
  // 2. "You approve it from the notch."
  termMove: 8.0,
  fly: 8.5,
  approvalOpen: 9.2,
  approveClick: 10.8,
  approvalClose: 11.4,
  approvedLine: 11.6,
  // 3. "Agents can ask, too."
  askLine: 13.3,
  askOpen: 13.6,
  askClick: 15.0,
  askClose: 15.6,
  // 4. "Every session, in its place."
  termOut: 17.0,
  panelOpen: 17.3,
  rowsIn: 17.55,
  chipsIn: 19.0,
  regroup: 19.9,
  panelClose: 21.8,
};

export const HEADLINES = [
  { eyebrow: "Outside agents", lines: ["You started it", "in the terminal."], accent: "terminal.", from: 4.15, to: 7.75 },
  { eyebrow: "Approvals", lines: ["You approve it", "from the notch."], accent: "notch.", from: 8.1, to: 12.75 },
  { eyebrow: "notch_ask over MCP", lines: ["Agents can", "ask, too."], accent: "ask,", from: 13.1, to: 16.75 },
  { eyebrow: "Session tags", lines: ["Every session,", "in its place."], accent: "place.", from: 17.1, to: 23.45 },
];

export const TERMINAL_TITLE = "acme-api — claude";

export const LINES: Line[] = [
  { at: 0.8, spans: [{ text: "~/acme-api ", color: TERM.prompt }, { text: "❯ ", color: TERM.dim }, { text: "claude" }] },
  { at: 1.5, spans: [{ text: "> ", color: TERM.dim }, { text: "Add a health check, then clear the old build" }], type: 0.6 },
  { at: 2.4, spans: [{ text: "⏺ ", color: TERM.tool }, { text: "Read", bold: true }, { text: "(src/server.ts)", color: TERM.dim }] },
  { at: 3.2, spans: [{ text: "⏺ ", color: TERM.tool }, { text: "Edit", bold: true }, { text: "(src/routes/health.ts) ", color: TERM.dim }, { text: "+18", color: TERM.add }] },
  { at: T.bash, spans: [{ text: "⏺ ", color: TERM.tool }, { text: "Bash", bold: true }, { text: "(rm -rf build)", color: TERM.dim }] },
  { at: T.approvedLine, spans: [{ text: "  ⎿ ", color: TERM.dim }, { text: "Approved from the notch", color: TERM.ok }] },
  { at: 12.1, spans: [{ text: "⏺ ", color: TERM.tool }, { text: "Bash", bold: true }, { text: "(npm test) ", color: TERM.dim }, { text: "✓ 42 passed", color: TERM.ok }] },
  { at: T.askLine, spans: [{ text: "⏺ ", color: TERM.tool }, { text: "notch_ask", bold: true }, { text: "(\"Deploy to staging?\")", color: TERM.dim }] },
  { at: 15.8, spans: [{ text: "  ⎿ ", color: TERM.dim }, { text: "\"Yes, after the tests\"", color: TERM.ok }] },
  { at: 16.2, spans: [{ text: "⏺ ", color: TERM.tool }, { text: "Deploying to staging…", bold: true }] },
];

export const COMMAND = "rm -rf build";
export const QUESTION = "Deploy to staging after the tests pass?";
export const OPTIONS = [
  { label: "Yes, after the tests", detail: "Ship once all 42 tests pass." },
  { label: "Not yet", detail: "Keep it on this branch for now." },
];

/** The list as it first drops in, mixed up. */
export const SESSIONS: Session[] = [
  { id: "a1", title: "Fix checkout flow", kind: "claude", project: "acme-shop", status: "waiting", tag: "teal" },
  { id: "i1", title: "Rotate API keys", kind: "codex", project: "infra", status: "running", tag: "orange" },
  { id: "s1", title: "Landing page copy", kind: "claude", project: "plantly", status: "idle", tag: "purple" },
  { id: "a2", title: "Invoice export", kind: "codex", project: "acme-shop", status: "running", tag: "teal" },
  { id: "i2", title: "Upgrade Postgres", kind: "claude", project: "infra", status: "done", tag: "orange" },
  { id: "s2", title: "Plant tracker app", kind: "codex", project: "plantly", status: "running", tag: "purple" },
];

/** The same sessions under their tags: what needs you first, then the most recent. */
export const GROUPS = [
  { name: "Client A", tag: "teal" as const, ids: ["a1", "a2"], note: "needs you", noteColor: "rgb(250,191,36)" },
  { name: "Infra", tag: "orange" as const, ids: ["i1", "i2"], note: "running", noteColor: "#33d2ee" },
  { name: "Side project", tag: "purple" as const, ids: ["s2", "s1"], note: "running", noteColor: "#33d2ee" },
];
