// The 2D middle of the launch film (4–24 s): a headline on the left, and on the right a stage with the notch hanging from
// the top edge and the terminal below it. Everything is driven by `t`, the film's time in seconds.
import { AbsoluteFill } from "remotion";
import {
  ApprovalCard, AskCard, Cursor, ease, GROUP_H, GroupHeader, mix, Notch, pop, ROW_H, SessionRow, SITE, T3, TAG, TagChip,
  Terminal, TERM, display, mono, sans, Wings,
} from "./kit";
import { COMMAND, GROUPS, HEADLINES, LINES, OPTIONS, QUESTION, SESSIONS, T, TERMINAL_TITLE } from "./story";

export const S = 1.7;
const STAGE = { left: 840, width: 980 };
const CX = STAGE.width / 2;

// MARK: notch geometry

const ROW_GAP = 6;
const GROUP_GAP = 6;
const mixedY = SESSIONS.map((_, i) => i * (ROW_H + ROW_GAP));
const groupedLayout = (() => {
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
    y += GROUP_GAP;
  }
  return { rows, headers, height: y - ROW_GAP - GROUP_GAP };
})();
const MIXED_H = SESSIONS.length * (ROW_H + ROW_GAP) - ROW_GAP;
export const PANEL = { w: 440, top: 40, chips: 26, gap: 10, bottom: 14 };
export const panelHeight = (regroup: number) =>
  PANEL.top + PANEL.chips + PANEL.gap + mix(MIXED_H, groupedLayout.height, regroup) + PANEL.bottom;

const APPROVAL = { w: 400, h: 162 };
const ASK = { w: 400, h: 222 };

type Wing = { tint: string; label?: string; kind: "claude" | "codex" };
const wingAt = (t: number): Wing => {
  if (t >= T.panelClose + 0.5) return { tint: T3.warning, label: "Client A · Claude needs approval", kind: "claude" };
  if (t >= T.wingsAmber && t < T.approvalClose + 0.4) return { tint: T3.warning, label: "needs approval", kind: "claude" };
  return { tint: T3.running, kind: "claude" };
};

const notchAt = (t: number) => {
  const a = ease(t, T.approvalOpen, T.approvalOpen + 0.5, "inOut") * (1 - ease(t, T.approvalClose, T.approvalClose + 0.5, "inOut"));
  const b = ease(t, T.askOpen, T.askOpen + 0.5, "inOut") * (1 - ease(t, T.askClose, T.askClose + 0.5, "inOut"));
  const c = ease(t, T.panelOpen, T.panelOpen + 0.7, "inOut") * (1 - ease(t, T.panelClose, T.panelClose + 0.7, "inOut"));
  const wing = wingAt(t);
  const labelled = wing.label ? (wing.label.length > 20 ? 370 : 300) : 250;
  const appear = ease(t, 4.15, 4.6);
  const wingsW = mix(179, labelled, appear);
  const regroup = ease(t, T.regroup, T.regroup + 1.1, "inOut");
  const w = wingsW + a * (APPROVAL.w - wingsW) + b * (ASK.w - wingsW) + c * (PANEL.w - wingsW);
  const h = 32 + a * (APPROVAL.h - 32) + b * (ASK.h - 32) + c * (panelHeight(regroup) - 32);
  const open = Math.max(a, b, c);
  return { w, h, a, b, c, open, wing, wingsOpacity: Math.max(0, 1 - open * 4) * appear, regroup };
};

// MARK: pieces

const Headline = ({ t }: { t: number }) => (
  <>
    {HEADLINES.map((headline) => {
      if (t < headline.from - 0.05 || t > headline.to + 0.4) return null;
      const out = ease(t, headline.to, headline.to + 0.35);
      let word = 0;
      return (
        <div key={headline.from} style={{ position: "absolute", left: 130, top: 0, bottom: 0, width: 700, display: "flex",
          flexDirection: "column", justifyContent: "center", opacity: 1 - out, transform: `translateY(${-24 * out}px)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 26, opacity: ease(t, headline.from, headline.from + 0.4),
            fontFamily: sans, fontWeight: 600, fontSize: 22, letterSpacing: "0.08em", textTransform: "uppercase", color: SITE.slate }}>
            <div style={{ width: 10, height: 10, borderRadius: 99, background: `linear-gradient(90deg, ${SITE.cometA}, ${SITE.cometB})` }} />
            {headline.eyebrow}
          </div>
          {headline.lines.map((line) => (
            <div key={line} style={{ fontFamily: display, fontWeight: 600, fontSize: 96, lineHeight: 1.02, letterSpacing: "-0.045em",
              color: SITE.ink, whiteSpace: "nowrap" }}>
              {line.split(" ").map((text) => {
                const at = headline.from + 0.12 + word++ * 0.07;
                const p = ease(t, at, at + 0.5);
                const accent = text === headline.accent;
                return (
                  <span key={text + at} style={{ display: "inline-block", marginRight: "0.24em", opacity: p,
                    transform: `translateY(${(1 - p) * 34}px)`, filter: `blur(${(1 - p) * 8}px)`,
                    ...(accent ? { background: `linear-gradient(90deg, ${SITE.cometA}, ${SITE.cometB})`, WebkitBackgroundClip: "text",
                      color: "transparent" } : {}) }}>
                    {text}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      );
    })}
  </>
);

/** The agent's own permission prompt, inside the terminal and then on its way to the notch. */
const PromptBox = ({ s, t }: { s: number; t: number }) => (
  <div style={{ border: `${1.2 * s}px solid rgba(250,191,36,0.7)`, borderRadius: 8 * s, padding: `${7 * s}px ${10 * s}px`,
    background: "rgba(250,191,36,0.08)", display: "flex", flexDirection: "column", gap: 4 * s, width: 460 * s, boxSizing: "border-box" }}>
    <div style={{ display: "flex", fontFamily: mono, fontSize: 12.5 * s, color: "rgb(240,240,244)" }}>
      Allow <span style={{ color: TERM.amber, margin: `0 ${6 * s}px` }}>Bash(rm -rf build)</span>?
      <span style={{ marginLeft: "auto", color: TERM.dim, opacity: 0.55 + 0.45 * Math.abs(Math.sin(t * 3)) }}>waiting for you…</span>
    </div>
    <div style={{ fontFamily: mono, fontSize: 12.5 * s, color: TERM.dim }}>
      <span style={{ color: TERM.amber }}>❯ Yes, allow</span>{"    "}No, tell it what to do
    </div>
  </div>
);

const TERM_SIZE = { w: 520, h: 300 };
// Where the prompt box sits inside the terminal: title bar, padding and five lines above it.
const BOX_TOP = 28 + 12 + 5 * (12.5 * 1.35 + 6);

const terminalAt = (t: number) => {
  const move = ease(t, T.termMove, T.termMove + 0.55, "inOut");
  return { top: mix(300, 520, move), scale: mix(1, 0.84, move), opacity: 1 - ease(t, T.termOut, T.termOut + 0.4) };
};

export const SessionsPanel = ({ t, regroup, s = S }: { t: number; regroup: number; s?: number }) => {
  const shown = ease(t, T.panelOpen + 0.35, T.panelOpen + 0.7) * (1 - ease(t, T.panelClose - 0.1, T.panelClose + 0.15));
  const chips = [
    { name: "All", selected: true },
    ...GROUPS.map((g) => ({ name: g.name, color: TAG[g.tag], count: g.ids.length, selected: false })),
  ];
  return (
    <div style={{ position: "absolute", left: 14 * s, right: 14 * s, top: PANEL.top * s, opacity: shown }}>
      <div style={{ display: "flex", gap: 6 * s, height: PANEL.chips * s, alignItems: "center" }}>
        {chips.map((chip, i) => {
          const p = ease(t, T.chipsIn + i * 0.09, T.chipsIn + 0.35 + i * 0.09);
          return (
            <TagChip key={chip.name} s={s} name={chip.name} color={"color" in chip ? chip.color : undefined}
              count={"count" in chip ? chip.count : undefined} selected={chip.selected}
              style={{ opacity: chip.name === "All" ? 1 : p, transform: `scale(${chip.name === "All" ? 1 : mix(0.7, 1, pop(t, T.chipsIn + i * 0.09, T.chipsIn + 0.4 + i * 0.09))})` }} />
          );
        })}
      </div>
      <div style={{ position: "relative", marginTop: PANEL.gap * s, height: mix(MIXED_H, groupedLayout.height, regroup) * s }}>
        {GROUPS.map((group, g) => (
          <div key={group.name} style={{ position: "absolute", left: 0, right: 0, top: groupedLayout.headers[g] * s }}>
            <GroupHeader s={s} name={group.name} color={TAG[group.tag]} count={group.ids.length} note={group.note}
              noteColor={group.noteColor} opacity={ease(regroup, 0.45 + g * 0.08, 0.9 + g * 0.05)} />
          </div>
        ))}
        {SESSIONS.map((session, i) => {
          const drop = ease(t, T.rowsIn + i * 0.15, T.rowsIn + 0.45 + i * 0.15);
          const order = GROUPS.flatMap((g) => g.ids).indexOf(session.id);
          const move = ease(t, T.regroup + order * 0.06, T.regroup + 0.85 + order * 0.06, "inOut");
          const y = mix(mixedY[i], groupedLayout.rows[session.id], move);
          return (
            <div key={session.id} style={{ position: "absolute", left: 0, right: 0, top: y * s, opacity: drop,
              transform: `translateY(${(1 - drop) * -18}px) scale(${mix(0.97, 1, drop)})` }}>
              <SessionRow s={s} session={session} edge={ease(t, T.regroup + 0.5 + order * 0.06, T.regroup + 0.9 + order * 0.06)} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

const cursorAt = (t: number, notchW: number) => {
  const left = CX - (notchW * S) / 2;
  // Approve, then the first answer.
  const approve = { x: left + (APPROVAL.w - 12 - 11 - 46) * S, y: 127 * S };
  const yes = { x: left + (12 + 11 + 90) * S, y: 122 * S };
  const home = { x: CX + 420, y: 760 };
  if (t >= T.approvalOpen && t < T.approvalClose + 0.4) {
    const p = ease(t, T.approveClick - 1.0, T.approveClick - 0.1, "inOut");
    const away = ease(t, T.approvalClose - 0.1, T.approvalClose + 0.4);
    return { x: mix(mix(home.x, approve.x, p), home.x, away), y: mix(mix(home.y, approve.y, p), home.y + 60, away),
      opacity: ease(t, T.approveClick - 1.1, T.approveClick - 0.8) * (1 - away), click: ease(t, T.approveClick, T.approveClick + 0.4) };
  }
  if (t >= T.askOpen && t < T.askClose + 0.4) {
    const p = ease(t, T.askClick - 1.0, T.askClick - 0.1, "inOut");
    const away = ease(t, T.askClose - 0.1, T.askClose + 0.4);
    return { x: mix(mix(home.x, yes.x, p), home.x, away), y: mix(mix(home.y, yes.y, p), home.y + 60, away),
      opacity: ease(t, T.askClick - 1.1, T.askClick - 0.8) * (1 - away), click: ease(t, T.askClick, T.askClick + 0.4) };
  }
  return { x: home.x, y: home.y, opacity: 0, click: 0 };
};

// MARK: chapters

export const Chapters = ({ t }: { t: number }) => {
  const notch = notchAt(t);
  const term = terminalAt(t);
  const showBox = t >= T.prompt && t < T.fly;
  const box = ease(t, T.prompt, T.prompt + 0.3);
  const flight = ease(t, T.fly, T.fly + 0.8, "inOut");
  const cursor = cursorAt(t, notch.w);
  const approvalContent = ease(t, T.approvalOpen + 0.3, T.approvalOpen + 0.55) * (1 - ease(t, T.approvalClose - 0.1, T.approvalClose + 0.1));
  const askContent = ease(t, T.askOpen + 0.3, T.askOpen + 0.55) * (1 - ease(t, T.askClose - 0.1, T.askClose + 0.1));

  // The prompt box's centre, in stage pixels, when it leaves the terminal.
  const start = { x: CX, y: term.top + (BOX_TOP + 26) * S * term.scale };
  const end = { x: CX, y: 40 };
  const ctrl = { x: CX + 300, y: (start.y + end.y) / 2 };
  const bx = (1 - flight) ** 2 * start.x + 2 * (1 - flight) * flight * ctrl.x + flight ** 2 * end.x;
  const by = (1 - flight) ** 2 * start.y + 2 * (1 - flight) * flight * ctrl.y + flight ** 2 * end.y;

  return (
    <AbsoluteFill style={{ background: SITE.canvas }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 640px at ${STAGE.left + CX}px 380px, rgba(124,92,246,0.10), transparent 70%),
        radial-gradient(700px 520px at ${STAGE.left + CX - 260}px 760px, rgba(61,123,247,0.08), transparent 70%)` }} />
      <Headline t={t} />
      <div style={{ position: "absolute", left: STAGE.left, top: 0, width: STAGE.width, height: "100%" }}>
        <div style={{ position: "absolute", left: CX - (TERM_SIZE.w * S) / 2, top: term.top, opacity: term.opacity,
          transform: `scale(${term.scale})`, transformOrigin: "top center" }}>
          <Terminal s={S} t={t} title={TERMINAL_TITLE} lines={LINES} width={TERM_SIZE.w} height={TERM_SIZE.h}>
            {showBox ? (
              <div style={{ opacity: box, transform: `translateY(${(1 - box) * 8}px)` }}>
                <PromptBox s={S} t={t} />
              </div>
            ) : null}
          </Terminal>
        </div>

        {t >= T.fly && t < T.fly + 0.85 ? (
          <div style={{ position: "absolute", left: bx, top: by, transform: `translate(-50%, -50%) scale(${mix(term.scale, 0.42, flight)})`,
            opacity: 1 - ease(t, T.fly + 0.6, T.fly + 0.82), filter: `drop-shadow(0 18px 30px rgba(10,12,20,${0.25 * flight}))` }}>
            <div style={{ background: "rgb(20,21,26)", borderRadius: 10 * S, padding: 6 * S }}>
              <PromptBox s={S} t={t} />
            </div>
          </div>
        ) : null}

        <Notch s={S} w={notch.w} h={notch.h} radius={notch.open > 0.2 ? 22 : 14}>
          <Wings s={S} w={notch.w} kind={notch.wing.kind} tint={notch.wing.tint} label={notch.wing.label} opacity={notch.wingsOpacity} />
          {notch.a > 0 ? (
            <div style={{ position: "absolute", left: 12 * S, right: 12 * S, top: 36 * S, opacity: approvalContent }}>
              <ApprovalCard s={S} session="Claude Code · acme-api" command={COMMAND}
                pressed={ease(t, T.approveClick - 0.05, T.approveClick + 0.05) * (1 - ease(t, T.approveClick + 0.1, T.approveClick + 0.25))}
                approved={ease(t, T.approveClick + 0.15, T.approveClick + 0.45)} />
            </div>
          ) : null}
          {notch.b > 0 ? (
            <div style={{ position: "absolute", left: 12 * S, right: 12 * S, top: 36 * S, opacity: askContent }}>
              <AskCard s={S} question={QUESTION} options={OPTIONS} picked={t >= T.askClick ? 0 : undefined}
                pressed={ease(t, T.askClick, T.askClick + 0.08) * (1 - ease(t, T.askClick + 0.1, T.askClick + 0.25))} />
            </div>
          ) : null}
          {notch.c > 0 ? <SessionsPanel t={t} regroup={notch.regroup} /> : null}
        </Notch>

        {cursor.opacity > 0 ? (
          <div style={{ opacity: cursor.opacity }}>
            <Cursor x={cursor.x} y={cursor.y} s={S * 0.9} click={cursor.click} />
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

