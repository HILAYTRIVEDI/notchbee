// The 1.3.0 launch video in the explainer style (see ../../STYLE.md): 36 s at 1920 x 1080, 60 fps, no cuts.
//   0–8 s      the problem: agent windows pile up, the tabs you check climb, your focus goes
//   8–11 s     the turn: "What if they all came to the notch?", then "Meet Notchbee 1.3."
//   11–15 s    terminal agents in the notch, and approving them from it
//   15–21 s    MCP: one command adds Notchbee, then notch_status, notch_notify and notch_ask, each in action
//   21–29 s    tags: tag a session, the list groups itself, filter by a chip, act on the whole group
//   29–36 s    what's in it, then the wordmark, the bee and where to get it
// The frame is the Mac's screen: the notch hangs from the top centre, headlines sit low on the left.
// Beats sit on the music's 120 BPM grid (0.5 s) where they can; the drop is at 10 s and the end hit at 32 s (scripts/music.mjs).
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  ApprovalCard, AskCard, Cursor, Dot, ease, GROUP_H, GroupHeader, mix, mono, Notch, pop, ROW_H, SessionRow, T3, TAG, TagChip,
  Terminal, TERM, Wings, sans, type Line, type Session,
} from "../launch/kit";
import { GROUPS, OPTIONS, QUESTION, SESSIONS } from "../launch/story";
import {
  BLUE, Bee, Bubble, Canvas, condensed, Counter, Glow, Headlines, INK, Keycap, NotchMark, Pill, Window, type AgentWindow,
  type Headline,
} from "./ui";

export const LAUNCH130 = { fps: 60, width: 1920, height: 1080, seconds: 36 };
export type Launch130Props = { hasMusic: boolean };

/** Every beat, in seconds. */
export const B = {
  // the problem
  w1: 0.3, w2: 1.4, wMore: 2.4,
  babysitter: 4.1,
  count: [4.6, 5.3, 6.0],
  bubbles: [6.2, 6.7, 7.2],
  focus: 6.3, gone: 7.1,
  windowsOut: 8.0,
  // the turn
  whatIf: 8.25,
  meet: 9.8,
  wingsIn: 10.0,
  // terminal agents
  terminalIn: 11.0,
  amber: 12.5,
  approvalOpen: 13.0,
  keys: 13.5,
  approve: 14.0,
  approvalClose: 14.6,
  // MCP
  mcp: 15.0,
  tools: 16.0,
  status: 17.0,
  notify: 18.0,
  notifyOut: 19.5,
  askOpen: 19.3,
  pickKey: 19.9,
  pick: 20.4,
  askClose: 20.9,
  mcpOut: 21.0,
  // tags
  panelOpen: 21.4,
  rowsIn: 21.7,
  tagMenu: 22.4,
  tagClick: 23.0,
  edges: 23.2,
  grouped: 23.6,
  chipsIn: 23.7,
  regroup: 24.0,
  filter: 25.5,
  filterClick: 25.9,
  groupMenu: 27.1,
  resolveClick: 28.0,
  panelClose: 28.9,
  // the end
  pills: 29.3,
  pillsOut: 31.5,
  wordmark: 31.9,
  tagline: 32.8,
  beeLand: 32.9,
  endPills: 33.3,
};

const HEADLINES: Headline[] = [
  { from: B.w1, to: 3.85, lines: [{ text: "You started one agent.", at: B.w1 }, { text: "Then another.", at: B.w2 }, { text: "Then four more.", at: B.wMore }] },
  { from: B.babysitter, to: 6.0, lines: [{ text: "Now you're a" }, { text: "full-time babysitter." }] },
  { from: B.focus, to: 7.85, lines: [{ text: "Your focus?", at: B.focus }, { text: "Gone.", at: B.gone }] },
  { from: B.whatIf, to: 9.5, lines: [{ text: "What if they all" }, { text: "came to the notch?" }] },
  { from: B.meet, to: 10.8, lines: [{ text: "Meet" }, { text: "Notchbee 1.3." }], accent: "Notchbee 1.3." },
  { from: B.terminalIn, to: 12.75, lines: [{ text: "Your terminal agents." }, { text: "Right in the notch." }], accent: "Right in the notch." },
  { from: 12.95, to: 14.75, lines: [{ text: "Approve them" }, { text: "from the notch." }], accent: "from the notch." },
  { from: B.mcp, to: 16.75, lines: [{ text: "Plug in any" }, { text: "MCP agent." }], accent: "MCP agent." },
  { from: B.status, to: 17.8, lines: [{ text: "It posts" }, { text: "its progress." }], accent: "progress." },
  { from: B.notify, to: 19.05, lines: [{ text: "Pings you" }, { text: "when it's done." }], accent: "done." },
  { from: 19.25, to: 21.05, lines: [{ text: "Or asks you," }, { text: "and waits." }], accent: "asks you," },
  { from: B.panelOpen, to: 23.4, lines: [{ text: "Tag every" }, { text: "session." }], accent: "Tag" },
  { from: B.grouped, to: 25.3, lines: [{ text: "Grouped by" }, { text: "what matters." }], accent: "what matters." },
  { from: B.filter, to: 26.9, lines: [{ text: "One tag," }, { text: "one click." }], accent: "one click." },
  { from: B.groupMenu, to: 28.95, lines: [{ text: "Clear the whole" }, { text: "group at once." }], accent: "group" },
  { from: 29.4, to: 31.45, lines: [{ text: "Every agent.", at: 29.4 }, { text: "One notch.", at: 29.9 }], accent: "One notch." },
];

// MARK: the problem

const WINDOWS: AgentWindow[] = [
  { x: 640, y: 96, at: B.w1, title: "Claude Code · acme-api", task: "Refactor the auth middleware", status: "Thinking…", statusColor: "#e08a63" },
  { x: 1150, y: 150, at: B.w2, title: "Codex · billing", task: "Fix the failing payment tests", status: "Running tests 38/142", statusColor: "#33b6e0" },
  { x: 820, y: 330, at: B.wMore, dark: true, title: "Terminal · infra", task: "Upgrade Postgres to 17",
    code: ["$ claude", "⏺ Migrating the database…", "  ⎿ 12 tables, 3 to go"], status: "Waiting on you", statusColor: T3.warning },
  { x: 1340, y: 400, at: B.wMore + 0.15, dark: true, title: "Terminal · mobile", task: "Fix the layout on small phones",
    code: ["$ codex", "⏺ Edit(src/Home.tsx) +42", "  ⎿ Run the tests? (y/n)"], status: "Waiting on you", statusColor: T3.warning },
  { x: 560, y: 415, at: B.wMore + 0.3, title: "Claude Code · docs", task: "Write the release notes", status: "Thinking…", statusColor: "#e08a63" },
  { x: 1140, y: 560, at: B.wMore + 0.45, title: "Codex · plantly", task: "Build the API server", status: "Running…", statusColor: "#33b6e0" },
];

const BUBBLES = [
  { x: 580, y: 50, text: "Is it done?" },
  { x: 1370, y: 330, text: "Is it stuck?" },
  { x: 600, y: 380, text: "Did it need me 10 minutes ago?!" },
];

const Problem = ({ t }: { t: number }) => {
  if (t > B.windowsOut + 0.6) return null;
  const out = ease(t, B.windowsOut, B.windowsOut + 0.45);
  // The pile shudders a little while the bubbles go off.
  const shake = ease(t, B.bubbles[0], B.bubbles[0] + 0.2) * (1 - out) * Math.sin(t * 38) * 3;
  return (
    <AbsoluteFill style={{ transform: `translate(${shake}px, ${-40 * out}px)` }}>
      {WINDOWS.map((w) => <Window key={w.title} w={w} t={t} out={out} />)}
      {BUBBLES.map((b, i) => <Bubble key={b.text} {...b} at={B.bubbles[i]} t={t} out={out} />)}
      <Counter x={1580} y={690} t={t} label="Terminal tabs checked" out={out}
        steps={[{ at: B.count[0], value: 4 }, { at: B.count[1], value: 12 }, { at: B.count[2], value: 20 }]} />
    </AbsoluteFill>
  );
};

// MARK: the notch

const S = 1.7;
const CX = 960;
const APPROVAL = { w: 400, h: 162 };
const ASK = { w: 400, h: 222 };
const ROW_GAP = 6;
const PANEL = { w: 440, top: 40, chips: 26, gap: 10, bottom: 14 };
const MIXED_H = SESSIONS.length * (ROW_H + ROW_GAP) - ROW_GAP;
const grouped = (() => {
  const rows: Record<string, number> = {};
  const headers: number[] = [];
  let y = 0;
  for (const group of GROUPS) {
    headers.push(y);
    y += GROUP_H + 2;
    for (const id of group.ids) {
      rows[id] = y;
      y += ROW_H + ROW_GAP;
    }
    y += 6;
  }
  return { rows, headers, height: y - ROW_GAP - 6 };
})();
// Filtered to the first tag: its header and its two rows, which are already at the top.
const FILTERED_H = GROUP_H + 2 + GROUPS[0].ids.length * (ROW_H + ROW_GAP) - ROW_GAP;
const listHeight = (regroup: number, filter: number) => mix(mix(MIXED_H, grouped.height, regroup), FILTERED_H, filter);
const panelHeight = (regroup: number, filter: number) =>
  PANEL.top + PANEL.chips + PANEL.gap + listHeight(regroup, filter) + PANEL.bottom;
/** Where the session list starts, in frame pixels from the top. */
const LIST_TOP = (PANEL.top + PANEL.chips + PANEL.gap) * S;

const notchAt = (t: number) => {
  const a = ease(t, B.approvalOpen, B.approvalOpen + 0.45, "inOut") * (1 - ease(t, B.approvalClose, B.approvalClose + 0.45, "inOut"));
  const b = ease(t, B.askOpen, B.askOpen + 0.45, "inOut") * (1 - ease(t, B.askClose, B.askClose + 0.45, "inOut"));
  const c = ease(t, B.panelOpen, B.panelOpen + 0.6, "inOut") * (1 - ease(t, B.panelClose, B.panelClose + 0.6, "inOut"));
  const amber = t >= B.amber && t < B.approvalClose + 0.35;
  const status = t >= B.status + 0.1 && t < B.askOpen + 0.1;
  const working = t >= B.terminalIn + 0.3 && t < B.panelClose + 0.6;
  // The wings open on "Meet Notchbee" and stay until the pills; at the end the notch is bare again.
  const wings = ease(t, B.wingsIn, B.wingsIn + 0.5, "inOut") * (1 - ease(t, B.pills - 0.2, B.pills + 0.3, "inOut"));
  const labelled = amber ? 330 : status ? 400 : working ? 290 : 250;
  const wingsW = mix(179, labelled, wings);
  const regroup = ease(t, B.regroup, B.regroup + 1.1, "inOut");
  const filter = ease(t, B.filterClick + 0.05, B.filterClick + 0.6, "inOut");
  const w = wingsW + a * (APPROVAL.w - wingsW) + b * (ASK.w - wingsW) + c * (PANEL.w - wingsW);
  const h = 32 + a * (APPROVAL.h - 32) + b * (ASK.h - 32) + c * (panelHeight(regroup, filter) - 32);
  const open = Math.max(a, b, c);
  const glowing = Math.max(
    ease(t, 8.7, 9.4) * (1 - ease(t, B.wingsIn - 0.1, B.wingsIn + 0.3)),
    ease(t, B.terminalIn + 0.4, B.terminalIn + 0.9) * (1 - ease(t, B.amber, B.amber + 0.3)),
    ease(t, B.status, B.status + 0.4) * (1 - ease(t, B.askOpen - 0.2, B.askOpen)),
  );
  return {
    w, h, a, b, c, open, regroup, filter,
    tint: amber ? T3.warning : working ? T3.running : "#7c8cff",
    label: amber ? "needs approval" : status ? "Running tests 38/142" : working ? "acme-api" : undefined,
    wingsOpacity: Math.max(0, 1 - open * 4) * ease(t, B.wingsIn + 0.25, B.wingsIn + 0.6) * wings,
    glow: glowing * (1 - open),
  };
};

const press = (t: number, at: number) => ease(t, at - 0.06, at) * (1 - ease(t, at + 0.12, at + 0.3));

const CLIENT_A = GROUPS[0];

const SessionsPanel = ({ t, regroup, filter }: { t: number; regroup: number; filter: number }) => {
  const shown = ease(t, B.panelOpen + 0.3, B.panelOpen + 0.6) * (1 - ease(t, B.panelClose - 0.1, B.panelClose + 0.15));
  const filtered = t >= B.filterClick;
  const resolved = t >= B.resolveClick + 0.15;
  const chips = [{ name: "All" }, ...GROUPS.map((g) => ({ name: g.name, color: TAG[g.tag], count: g.ids.length }))];
  return (
    <div style={{ position: "absolute", left: 14 * S, right: 14 * S, top: PANEL.top * S, opacity: shown }}>
      <div style={{ display: "flex", gap: 6 * S, height: PANEL.chips * S, alignItems: "center" }}>
        {chips.map((chip, i) => {
          const at = B.chipsIn + i * 0.09;
          const first = i === 0;
          const selected = filtered ? chip.name === CLIENT_A.name : first;
          return (
            <TagChip key={chip.name} s={S} name={chip.name} color={"color" in chip ? chip.color : undefined}
              count={"count" in chip ? chip.count : undefined} selected={selected}
              style={{ opacity: first ? 1 : ease(t, at, at + 0.3),
                transform: `scale(${first ? 1 : mix(0.7, 1, pop(t, at, at + 0.4)) * (chip.name === CLIENT_A.name ? 1 - press(t, B.filterClick) * 0.08 : 1)})`,
                ...(selected && !first ? { borderColor: TAG[CLIENT_A.tag] } : {}) }} />
          );
        })}
      </div>
      <div style={{ position: "relative", marginTop: PANEL.gap * S, height: listHeight(regroup, filter) * S }}>
        {GROUPS.map((group, g) => {
          const done = g === 0 && resolved;
          return (
            <div key={group.name} style={{ position: "absolute", left: 0, right: 0, top: grouped.headers[g] * S,
              opacity: g === 0 ? 1 : 1 - filter }}>
              <GroupHeader s={S} name={group.name} color={TAG[group.tag]} count={group.ids.length}
                note={done ? "all done" : group.note} noteColor={done ? T3.success : group.noteColor}
                opacity={ease(regroup, 0.45 + g * 0.08, 0.9 + g * 0.05)} />
            </div>
          );
        })}
        {SESSIONS.map((session, i) => {
          const drop = ease(t, B.rowsIn + i * 0.1, B.rowsIn + 0.4 + i * 0.1);
          const order = GROUPS.flatMap((g) => g.ids).indexOf(session.id);
          const move = ease(t, B.regroup + order * 0.06, B.regroup + 0.85 + order * 0.06, "inOut");
          const y = mix(i * (ROW_H + ROW_GAP), grouped.rows[session.id], move);
          const mine = CLIENT_A.ids.includes(session.id);
          // The first row is tagged from the menu; the rest already carry their tags.
          const edge = i === 0 ? ease(t, B.tagClick + 0.1, B.tagClick + 0.4) : ease(t, B.edges + i * 0.07, B.edges + 0.3 + i * 0.07);
          const shownSession: Session = mine && resolved ? { ...session, status: "done" } : session;
          const flash = mine ? ease(t, B.resolveClick + 0.1, B.resolveClick + 0.25) * (1 - ease(t, B.resolveClick + 0.3, B.resolveClick + 0.7)) : 0;
          return (
            <div key={session.id} style={{ position: "absolute", left: 0, right: 0, top: y * S, opacity: drop * (mine ? 1 : 1 - filter),
              transform: `translateY(${(1 - drop) * -18}px) scale(${mix(0.97, 1, drop)})`,
              boxShadow: flash ? `0 0 0 ${2 * S}px rgba(51,212,153,${0.6 * flash})` : undefined, borderRadius: 10 * S }}>
              <SessionRow s={S} session={shownSession} edge={edge} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** A context menu, as the app draws it over the notch. `hover` is the highlighted item. */
const Menu = ({ x, y, items, hover, p, pressed = 0 }: {
  x: number; y: number; items: { label: string; color?: string; divider?: boolean; hint?: string }[]; hover?: number; p: number; pressed?: number;
}) => {
  if (p <= 0) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 300, padding: 7, borderRadius: 13, background: "rgba(38,38,42,0.97)",
      border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 24px 60px rgba(10,12,20,0.4)", opacity: p,
      transform: `scale(${mix(0.94, 1, p)})`, transformOrigin: "top left" }}>
      {items.map((item, i) => (
        <div key={item.label}>
          {item.divider ? <div style={{ height: 1, background: "rgba(255,255,255,0.1)", margin: "5px 8px" }} /> : null}
          <div style={{ height: 40, display: "flex", alignItems: "center", gap: 11, padding: "0 12px", borderRadius: 8,
            background: hover === i ? `rgba(77,97,235,${1 - pressed * 0.3})` : "transparent", fontFamily: sans, fontWeight: 500,
            fontSize: 19, color: T3.fg }}>
            {item.color ? <Dot color={item.color} s={1} size={11} /> : null}
            {item.label}
            {item.hint ? <span style={{ marginLeft: "auto", color: T3.faint, fontSize: 16 }}>{item.hint}</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
};

const TAG_MENU = { x: 1290, y: 128 };
const GROUP_MENU = { x: 700, y: LIST_TOP + 52 };
const MENU_ITEM = (menu: { y: number }, i: number) => menu.y + 7 + 20 + i * 40;

const Menus = ({ t }: { t: number }) => {
  const tag = ease(t, B.tagMenu, B.tagMenu + 0.2) * (1 - ease(t, B.tagClick + 0.1, B.tagClick + 0.25));
  const group = ease(t, B.groupMenu + 0.2, B.groupMenu + 0.4) * (1 - ease(t, B.resolveClick + 0.1, B.resolveClick + 0.25));
  return (
    <>
      <Menu x={TAG_MENU.x} y={TAG_MENU.y} p={tag} hover={t > B.tagClick - 0.25 ? 0 : undefined} pressed={press(t, B.tagClick)}
        items={[
          ...GROUPS.map((g) => ({ label: g.name, color: TAG[g.tag] })),
          { label: "No tag", divider: true },
          { label: "New tag…" },
        ]} />
      <Menu x={GROUP_MENU.x} y={GROUP_MENU.y} p={group} hover={t > B.resolveClick - 0.25 ? 0 : undefined} pressed={press(t, B.resolveClick)}
        items={[
          { label: "Resolve All", hint: "2" },
          { label: "Archive All", hint: "2" },
          { label: "Collapse", divider: true },
          { label: `Show Only ${CLIENT_A.name}` },
        ]} />
    </>
  );
};

// The pointer for the tag section: tag a row, pick a chip, open the group's menu.
const CURSOR_KEYS: [number, number, number][] = [
  [22.1, 1560, 560],
  [22.8, TAG_MENU.x + 110, MENU_ITEM(TAG_MENU, 0)],
  [23.2, TAG_MENU.x + 110, MENU_ITEM(TAG_MENU, 0)],
  [23.9, 1480, 560],
  [25.2, 1480, 560],
  [25.8, 760, 104],
  [26.9, 760, 104],
  [27.2, 720, LIST_TOP + 22],
  [27.4, 720, LIST_TOP + 22],
  [27.9, GROUP_MENU.x + 120, MENU_ITEM(GROUP_MENU, 0)],
  [28.4, GROUP_MENU.x + 120, MENU_ITEM(GROUP_MENU, 0)],
  [28.9, 1300, 640],
];
const CLICKS = [B.tagClick, B.filterClick, B.groupMenu, B.resolveClick];

const Pointer = ({ t }: { t: number }) => {
  const opacity = ease(t, 22.1, 22.35) * (1 - ease(t, 28.5, 28.85));
  if (opacity <= 0) return null;
  let x = CURSOR_KEYS[0][1];
  let y = CURSOR_KEYS[0][2];
  for (let i = 1; i < CURSOR_KEYS.length; i++) {
    const [a, ax, ay] = CURSOR_KEYS[i - 1];
    const [b, bx, by] = CURSOR_KEYS[i];
    if (t >= a) {
      const p = ease(t, a, b, "inOut");
      x = mix(ax, bx, p);
      y = mix(ay, by, p);
    }
  }
  const click = CLICKS.map((c) => (t >= c && t < c + 0.4 ? (t - c) / 0.4 : 0)).find((v) => v > 0) ?? 0;
  return (
    <div style={{ position: "absolute", inset: 0, opacity }}>
      <Cursor x={x} y={y} s={1.6} click={click} />
    </div>
  );
};

const TheNotch = ({ t }: { t: number }) => {
  const n = notchAt(t);
  const approval = ease(t, B.approvalOpen + 0.25, B.approvalOpen + 0.5) * (1 - ease(t, B.approvalClose - 0.1, B.approvalClose + 0.1));
  const ask = ease(t, B.askOpen + 0.25, B.askOpen + 0.5) * (1 - ease(t, B.askClose - 0.1, B.askClose + 0.1));
  // "Meet Notchbee": the notch breathes once before the wings open.
  const breathe = 1 + 0.05 * Math.sin(Math.PI * ease(t, B.meet - 0.1, B.wingsIn + 0.1));
  return (
    <AbsoluteFill>
      <Glow width={n.w * S * 0.8} top={n.h * S - 6} t={t} opacity={n.glow}
        color={t > B.terminalIn ? T3.running : "#6a7dff"} />
      <div style={{ position: "absolute", inset: 0, transform: `scale(${breathe})`, transformOrigin: "top center" }}>
        <Notch s={S} w={n.w} h={n.h} radius={n.open > 0.2 ? 22 : 14}>
          <Wings s={S} w={n.w} kind="claude" tint={n.tint} label={n.label} opacity={n.wingsOpacity} />
          {n.a > 0 ? (
            <div style={{ position: "absolute", left: 12 * S, right: 12 * S, top: 36 * S, opacity: approval }}>
              <ApprovalCard s={S} session="Claude Code · acme-api" command="rm -rf build"
                pressed={press(t, B.approve)} approved={ease(t, B.approve + 0.12, B.approve + 0.4)} />
            </div>
          ) : null}
          {n.b > 0 ? (
            <div style={{ position: "absolute", left: 12 * S, right: 12 * S, top: 36 * S, opacity: ask }}>
              <AskCard s={S} question={QUESTION} options={OPTIONS} picked={t >= B.pick ? 0 : undefined} pressed={press(t, B.pick)} />
            </div>
          ) : null}
          {n.c > 0 ? <SessionsPanel t={t} regroup={n.regroup} filter={n.filter} /> : null}
        </Notch>
      </div>
    </AbsoluteFill>
  );
};

/** ⌘ ↵ under the approval card, and 1 under the question. */
const Keys = ({ t }: { t: number }) => {
  const approve = ease(t, B.keys, B.keys + 0.3) * (1 - ease(t, B.approvalClose - 0.2, B.approvalClose + 0.1));
  const answer = ease(t, B.pickKey, B.pickKey + 0.3) * (1 - ease(t, B.askClose - 0.2, B.askClose + 0.1));
  const row = (keys: { label: string; at: number }[], top: number, p: number) => (
    <div style={{ position: "absolute", left: 0, right: 0, top, display: "flex", justifyContent: "center", gap: 14, opacity: p,
      filter: `blur(${(1 - p) * 8}px)`, transform: `translateY(${(1 - p) * 14}px)` }}>
      {keys.map((k) => <Keycap key={k.label} label={k.label} press={press(t, k.at)} />)}
    </div>
  );
  return (
    <>
      {approve > 0 ? row([{ label: "⌘", at: B.approve - 0.05 }, { label: "↵", at: B.approve }], (APPROVAL.h + 24) * S, approve) : null}
      {answer > 0 ? row([{ label: "1", at: B.pick }], (ASK.h + 20) * S, answer) : null}
    </>
  );
};

// MARK: the terminal

const prompt = (cmd: string, at: number, type?: number): Line =>
  ({ at, type, spans: [{ text: "~/acme-api ", color: TERM.prompt }, { text: "❯ ", color: TERM.dim }, { text: cmd }] });
const tool = (name: string, args: string, at: number): Line =>
  ({ at, spans: [{ text: "⏺ ", color: TERM.tool }, { text: name, bold: true }, { text: args, color: TERM.dim }] });

// The agent at work, stopping for an approval.
const AGENT_LINES: Line[] = [
  prompt("claude", B.terminalIn + 0.2),
  { at: B.terminalIn + 0.55, spans: [{ text: "> ", color: TERM.dim }, { text: "Clear the old build, then ship it" }], type: 0.5 },
  tool("Read", "(package.json)", 11.9),
  tool("Bash", "(rm -rf build)", 12.3),
  { at: B.approve + 0.35, spans: [{ text: "  ⎿ ", color: TERM.dim }, { text: "Approved from the notch", color: TERM.ok }] },
];

// After a clear: one command adds Notchbee's MCP server, and a new session uses its three tools.
const MCP_LINES: Line[] = [
  prompt("claude mcp add --scope user notchbee -- \\", B.mcp + 0.1, 0.45),
  { at: B.mcp + 0.5, type: 0.4, spans: [{ text: "    /Applications/Notchbee.app/Contents/Helpers/notchbee mcp" }] },
  { at: B.mcp + 1.0, spans: [{ text: "✓ ", color: TERM.ok }, { text: "Added MCP server notchbee to user config", color: TERM.ok }] },
  prompt("claude", 16.4),
  { at: 16.6, spans: [{ text: "> ", color: TERM.dim }, { text: "Run the tests, then deploy to staging" }], type: 0.35 },
  tool("notch_status", "(\"Running tests 38/142\")", B.status),
  tool("notch_notify", "(\"Build finished\")", B.notify),
  tool("notch_ask", "(\"Deploy to staging?\")", B.askOpen - 0.1),
  { at: B.pick + 0.35, spans: [{ text: "  ⎿ ", color: TERM.dim }, { text: "\"Yes, after the tests\"", color: TERM.ok }] },
];

const TerminalCard = ({ t }: { t: number }) => {
  const p = ease(t, B.terminalIn, B.terminalIn + 0.45);
  const out = ease(t, B.mcpOut, B.mcpOut + 0.4);
  if (p <= 0 || out >= 1) return null;
  const mcp = t >= B.mcp;
  // A blink as the screen clears between the two sessions.
  const clear = 1 - 0.6 * ease(t, B.mcp - 0.12, B.mcp) * (1 - ease(t, B.mcp, B.mcp + 0.12));
  return (
    <div style={{ position: "absolute", left: 1240, top: 590, opacity: p * (1 - out) * clear, filter: `blur(${(1 - p) * 10 + out * 14}px)`,
      transform: `translateY(${(1 - p) * 30}px)` }}>
      <Terminal s={1.15} t={t} title="acme-api — claude" lines={mcp ? MCP_LINES : AGENT_LINES} width={540} height={300} />
    </div>
  );
};

// MARK: MCP

const TOOLS = [
  { name: "notch_status", detail: "Posts progress to the notch", from: B.status, to: B.notify },
  { name: "notch_notify", detail: "Sends a Mac notification", from: B.notify, to: B.askOpen - 0.05 },
  { name: "notch_ask", detail: "Asks you, and waits", from: B.askOpen - 0.05, to: B.mcpOut },
];

const ToolTiles = ({ t }: { t: number }) => {
  if (t < B.tools - 0.1 || t > B.mcpOut + 0.5) return null;
  const out = ease(t, B.mcpOut, B.mcpOut + 0.4);
  const anyActive = TOOLS.some((tool) => t >= tool.from && t < tool.to);
  return (
    <div style={{ position: "absolute", left: 118, top: 236, display: "flex", flexDirection: "column", gap: 18, opacity: 1 - out,
      filter: `blur(${out * 14}px)` }}>
      {TOOLS.map((tool, i) => {
        const at = B.tools + i * 0.15;
        const p = ease(t, at, at + 0.3);
        const active = ease(t, tool.from, tool.from + 0.25) * (1 - ease(t, tool.to - 0.1, tool.to + 0.15));
        return (
          <div key={tool.name} style={{ width: 500, padding: "20px 26px", borderRadius: 20, background: "#fff", transformOrigin: "left center",
            border: `2px solid ${active > 0.5 ? BLUE : "rgba(10,12,20,0.06)"}`,
            boxShadow: `0 ${mix(12, 22, active)}px ${mix(30, 50, active)}px rgba(30,40,80,${mix(0.12, 0.22, active)})`,
            opacity: p * (anyActive ? mix(0.45, 1, active) : 1), transform: `translateX(${(1 - p) * -30 + active * 14}px) scale(${pop(t, at, at + 0.38) * (1 + active * 0.04)})`,
            filter: `blur(${(1 - p) * 8}px)` }}>
            <div style={{ fontFamily: mono, fontWeight: 500, fontSize: 36, color: active > 0.5 ? BLUE : INK }}>{tool.name}</div>
            <div style={{ marginTop: 6, fontFamily: sans, fontWeight: 500, fontSize: 23, color: "#5b6172" }}>{tool.detail}</div>
          </div>
        );
      })}
    </div>
  );
};

/** The Mac notification `notch_notify` sends, sliding in at the top right. */
const Notification = ({ t }: { t: number }) => {
  const p = ease(t, B.notify + 0.15, B.notify + 0.55);
  const out = ease(t, B.notifyOut, B.notifyOut + 0.35);
  if (p <= 0 || out >= 1) return null;
  return (
    <div style={{ position: "absolute", left: 1440, top: 28, width: 450, padding: "16px 18px", borderRadius: 22, display: "flex", gap: 14,
      background: "rgba(255,255,255,0.92)", border: "1px solid rgba(10,12,20,0.06)", boxShadow: "0 22px 50px rgba(30,40,80,0.2)",
      opacity: p * (1 - out), transform: `translateX(${(1 - p) * 480 + out * 480}px)` }}>
      <div style={{ width: 50, height: 50, borderRadius: 12, background: INK, display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0 }}>
        <NotchMark width={34} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, flex: 1 }}>
        <div style={{ display: "flex", fontFamily: sans, fontWeight: 700, fontSize: 19, color: INK }}>
          Build finished <span style={{ marginLeft: "auto", fontWeight: 500, fontSize: 16, color: "#8a90a2" }}>now</span>
        </div>
        <div style={{ fontFamily: sans, fontWeight: 500, fontSize: 18, color: "#4a5066" }}>acme-api · 142 tests passed</div>
      </div>
    </div>
  );
};

// MARK: what's in it, and the end

const PILL_ROWS = [
  ["Claude Code", "Codex", "Any MCP agent"],
  ["notch_status", "notch_notify", "notch_ask"],
  ["Session tags", "Tag filters", "Group actions"],
];

const Spark = () => <div style={{ width: 10, height: 10, borderRadius: 99, background: "linear-gradient(135deg, #73a8fd, #9e73ff)" }} />;

const Features = ({ t }: { t: number }) => {
  if (t < B.pills - 0.1 || t > B.pillsOut + 0.6) return null;
  const out = ease(t, B.pillsOut, B.pillsOut + 0.4);
  return (
    <div style={{ position: "absolute", left: 700, top: 190, display: "flex", flexDirection: "column", gap: 18, opacity: 1 - out,
      filter: `blur(${out * 14}px)` }}>
      {PILL_ROWS.map((row, r) => (
        <div key={r} style={{ display: "flex", gap: 16, marginLeft: [0, 80, 30][r] }}>
          {row.map((label, i) => {
            const at = B.pills + (r * 3 + i) * 0.11;
            const p = ease(t, at, at + 0.25);
            return (
              <Pill key={label} label={label} glyph={<Spark />}
                style={{ opacity: p, transform: `scale(${pop(t, at, at + 0.38)})`, filter: `blur(${(1 - p) * 6}px)`,
                  ...(r === 1 ? { fontFamily: mono, fontWeight: 500 } : {}) }} />
            );
          })}
        </div>
      ))}
    </div>
  );
};

// The bee's flight to the wordmark: a quadratic curve from the top right, drawn as a dotted trail behind it.
const FLIGHT = { from: { x: 1840, y: 110 }, ctrl: { x: 1700, y: 700 }, to: { x: 1500, y: 350 } };
const along = (p: number) => ({
  x: (1 - p) ** 2 * FLIGHT.from.x + 2 * (1 - p) * p * FLIGHT.ctrl.x + p ** 2 * FLIGHT.to.x,
  y: (1 - p) ** 2 * FLIGHT.from.y + 2 * (1 - p) * p * FLIGHT.ctrl.y + p ** 2 * FLIGHT.to.y,
});

const End = ({ t }: { t: number }) => {
  if (t < B.wordmark - 0.1) return null;
  const mark = ease(t, B.wordmark, B.wordmark + 0.5);
  const flight = ease(t, B.wordmark + 0.1, B.beeLand, "inOut");
  const bee = along(flight);
  const hover = t > B.beeLand ? Math.sin((t - B.beeLand) * 4) * 6 : 0;
  const trail = Array.from({ length: 26 }, (_, i) => i / 25).filter((p) => p < flight - 0.04);
  const tagline = ease(t, B.tagline, B.tagline + 0.45);
  const pills = ["Free & open source", "macOS 26+", "New in 1.3.0", "notchbee.vercel.app"];
  return (
    <AbsoluteFill>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {trail.map((p) => {
          const at = along(p);
          return <circle key={p} cx={at.x} cy={at.y + 40} r={3} fill="#9aa6c8" opacity={0.7 * (1 - ease(t, 34.6, 35.2))} />;
        })}
      </svg>
      <div style={{ position: "absolute", left: 560, top: 340, display: "flex", alignItems: "center", gap: 30, opacity: mark,
        filter: `blur(${(1 - mark) * 16}px)`, transform: `scale(${mix(0.94, 1, mark)})`, transformOrigin: "left center" }}>
        <NotchMark width={150} />
        <span style={{ fontFamily: condensed, fontWeight: 800, fontStretch: "80%", fontSize: 176, letterSpacing: "-0.03em",
          lineHeight: 1, color: INK }}>Notchbee</span>
      </div>
      <div style={{ position: "absolute", left: bee.x - 60, top: bee.y - 60 + hover, opacity: ease(t, B.wordmark + 0.1, B.wordmark + 0.3) }}>
        <Bee size={120} t={t} tilt={mix(-25, 8, flight)} />
      </div>
      <div style={{ position: "absolute", left: 566, top: 580, fontFamily: sans, fontWeight: 600, fontSize: 44, letterSpacing: "-0.02em",
        color: INK, opacity: tagline, filter: `blur(${(1 - tagline) * 10}px)`, transform: `translateY(${(1 - tagline) * 16}px)` }}>
        Your coding agents, living in the notch.
      </div>
      <div style={{ position: "absolute", left: 566, top: 672, display: "flex", gap: 14 }}>
        {pills.map((label, i) => {
          const at = B.endPills + i * 0.12;
          return (
            <Pill key={label} label={label} dark={i === pills.length - 1}
              style={{ opacity: ease(t, at, at + 0.25), transform: `scale(${pop(t, at, at + 0.38)})`, fontSize: 22, height: 52 }} />
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// MARK: sound

type Sound = "riser" | "whoosh" | "tick" | "alert" | "land" | "click" | "chime" | "pop" | "snap" | "swell";
const cue = (at: number, sound: Sound, volume = 0.6) => ({ at, sound, volume });

const SFX = [
  cue(B.w1, "pop", 0.4), cue(B.w2, "pop", 0.4),
  ...[0, 1, 2, 3].map((i) => cue(B.wMore + i * 0.15, "pop", 0.32)),
  ...B.count.slice(1).map((at) => cue(at, "tick", 0.5)),
  ...B.bubbles.map((at) => cue(at, "alert", 0.32)),
  cue(B.windowsOut, "whoosh", 0.45),
  cue(B.wingsIn, "land", 0.45),
  cue(B.terminalIn, "whoosh", 0.35),
  cue(B.amber, "alert", 0.45),
  cue(B.approvalOpen, "land", 0.6),
  cue(B.approve, "click", 0.8),
  cue(B.approve + 0.15, "chime", 0.5),
  // MCP
  cue(B.mcp + 1.0, "chime", 0.35),
  ...TOOLS.map((_, i) => cue(B.tools + i * 0.15, "pop", 0.35)),
  cue(B.status, "tick", 0.45),
  cue(B.notify + 0.2, "whoosh", 0.3),
  cue(B.notify + 0.45, "chime", 0.45),
  cue(B.askOpen, "land", 0.55),
  cue(B.pick, "click", 0.8),
  cue(B.pick + 0.35, "chime", 0.4),
  cue(B.mcpOut, "whoosh", 0.35),
  // tags
  cue(B.panelOpen, "land", 0.5),
  ...SESSIONS.map((_, i) => cue(B.rowsIn + i * 0.1, "pop", 0.28)),
  cue(B.tagMenu, "tick", 0.4),
  cue(B.tagClick, "click", 0.7),
  cue(B.chipsIn, "tick", 0.4),
  cue(B.regroup, "whoosh", 0.35),
  cue(B.regroup + 0.95, "snap", 0.55),
  cue(B.filterClick, "click", 0.7),
  cue(B.filterClick + 0.3, "snap", 0.4),
  cue(B.groupMenu, "click", 0.5),
  cue(B.resolveClick, "click", 0.7),
  cue(B.resolveClick + 0.2, "chime", 0.5),
  cue(B.panelClose, "whoosh", 0.35),
  ...PILL_ROWS.flat().map((_, i) => cue(B.pills + i * 0.11, "pop", 0.26)),
  cue(B.pillsOut, "whoosh", 0.4),
  cue(B.beeLand, "chime", 0.45),
];

// MARK: the film

export const Launch130 = ({ hasMusic }: Launch130Props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  return (
    <Canvas t={t}>
      <Problem t={t} />
      <TerminalCard t={t} />
      <ToolTiles t={t} />
      <Features t={t} />
      <End t={t} />
      <TheNotch t={t} />
      <Keys t={t} />
      <Menus t={t} />
      <Notification t={t} />
      <Pointer t={t} />
      <Headlines t={t} items={HEADLINES} />
      <AbsoluteFill style={{ background: "#f1f3f9", opacity: interpolate(frame, [0, 12], [1, 0], { extrapolateRight: "clamp" }) }} />

      {SFX.map((c, i) => (
        <Sequence key={i} from={Math.round(c.at * fps)} durationInFrames={Math.round(3 * fps)}>
          <Audio src={staticFile(`launch/sfx/${c.sound}.wav`)} volume={c.volume} />
        </Sequence>
      ))}
      {hasMusic ? (
        <Audio src={staticFile("launch/music.mp3")}
          volume={(f) => interpolate(f, [0, 20, durationInFrames - 90, durationInFrames - 1], [0, 0.75, 0.75, 0], {
            extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
      ) : null}
    </Canvas>
  );
};
