// The notch's UI, redrawn for the 1.3.0 launch film from the app's own tokens (Notchpilot/Sources/Panel/Theme.swift)
// and the recordings in ../public/media. Every size is in points and multiplied by `s`, so the same pieces draw the
// 2D chapters (about 1.7 px per pt) and the laptop's screen texture (2 px per pt, a Retina capture).
import type { CSSProperties, ReactNode } from "react";
import { interpolate } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/BricolageGrotesque";
import { loadFont as loadSans } from "@remotion/google-fonts/Geist";
import { loadFont as loadMono } from "@remotion/google-fonts/GeistMono";

export const display = loadDisplay("normal", { weights: ["600", "700"], subsets: ["latin"] }).fontFamily;
export const sans = loadSans("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;

/** The app's dark theme. */
export const T3 = {
  panel: "#000000",
  card: "rgb(16,16,16)",
  fill: "rgba(255,255,255,0.045)",
  fillHover: "rgba(255,255,255,0.09)",
  border: "rgba(255,255,255,0.08)",
  borderStrong: "rgba(255,255,255,0.15)",
  fg: "rgb(245,245,245)",
  muted: "rgb(163,163,163)",
  faint: "rgb(115,115,115)",
  warning: "rgb(250,191,36)",
  success: "rgb(51,212,153)",
  primary: "rgb(77,97,235)",
  running: "#33d2ee",
  claude: "#d97757",
};

/** The site's palette, for the light chapters. */
export const SITE = {
  canvas: "#f3f5f9",
  ink: "#0a0c14",
  slate: "#586076",
  cometA: "#3d7bf7",
  cometB: "#7c5cf6",
};

/** Tag colors, as in SessionTagViews.swift. */
export const TAG = {
  teal: "rgb(64,194,199)",
  orange: "rgb(245,148,66)",
  purple: "rgb(166,120,242)",
};

// MARK: timing

const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const inOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** 0 before `a`, 1 after `b`, eased between. */
export const ease = (t: number, a: number, b: number, curve: "out" | "inOut" = "out") =>
  interpolate(t, [a, b], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: curve === "out" ? outCubic : inOutCubic,
  });

/** A small overshoot, for things that land. */
export const pop = (t: number, a: number, b: number) => {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1);
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};

export const mix = (a: number, b: number, p: number) => a + (b - a) * p;

// MARK: pieces

export const ProviderBadge = ({ kind, s, size = 24 }: { kind: "claude" | "codex"; s: number; size?: number }) => {
  const box: CSSProperties = {
    width: size * s,
    height: size * s,
    borderRadius: 6 * s,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    border: `${1 * s}px solid ${kind === "claude" ? "rgba(217,119,87,0.35)" : T3.borderStrong}`,
    background: kind === "claude" ? "rgba(217,119,87,0.14)" : "rgba(255,255,255,0.06)",
  };
  return (
    <div style={box}>
      {kind === "claude" ? (
        <svg width={size * 0.55 * s} height={size * 0.55 * s} viewBox="0 0 20 20">
          <path d="M10 0 C10.9 6.2 13.8 9.1 20 10 C13.8 10.9 10.9 13.8 10 20 C9.1 13.8 6.2 10.9 0 10 C6.2 9.1 9.1 6.2 10 0Z" fill={T3.claude} />
        </svg>
      ) : (
        <span style={{ fontFamily: mono, fontSize: size * 0.42 * s, color: T3.fg, letterSpacing: -0.5 * s }}>{"</>"}</span>
      )}
    </div>
  );
};

export const Dot = ({ color, s, size = 6 }: { color: string; s: number; size?: number }) => (
  <div style={{ width: size * s, height: size * s, borderRadius: 99, background: color, flexShrink: 0 }} />
);

/**
 * The notch: black, flush with the top edge, rounded below. `w` and `h` are its current size in points; it grows
 * from the hardware notch (179 x 32) into the wings and the open panel.
 */
export const Notch = ({ s, w, h, radius = 20, children, style }: {
  s: number; w: number; h: number; radius?: number; children?: ReactNode; style?: CSSProperties;
}) => (
  <div
    style={{
      position: "absolute",
      top: 0,
      left: "50%",
      width: w * s,
      height: h * s,
      transform: "translateX(-50%)",
      background: T3.panel,
      borderBottomLeftRadius: radius * s,
      borderBottomRightRadius: radius * s,
      overflow: "hidden",
      boxShadow: `0 ${18 * s}px ${50 * s}px rgba(10,12,20,0.18)`,
      ...style,
    }}
  >
    {children}
  </div>
);

/** What the collapsed notch's wings show: a badge on the left, a status on the right of the hardware notch. */
export const Wings = ({ s, w, kind, tint, label, opacity = 1 }: {
  s: number; w: number; kind: "claude" | "codex"; tint: string; label?: string; opacity?: number;
}) => (
  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "space-between",
    padding: `0 ${12 * s}px`, opacity }}>
    <ProviderBadge kind={kind} s={s} size={18} />
    <div style={{ display: "flex", alignItems: "center", gap: 6 * s, maxWidth: (w - 179) / 2 * s + 60 * s, justifyContent: "flex-end" }}>
      {label ? (
        <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 11 * s, color: tint, whiteSpace: "nowrap" }}>{label}</span>
      ) : null}
      <Dot color={tint} s={s} size={7} />
    </div>
  </div>
);

export const Shield = ({ s, color }: { s: number; color: string }) => (
  <svg width={13 * s} height={14 * s} viewBox="0 0 13 14">
    <path d="M6.5 0 L13 2.4 V6.6 C13 10.3 10.3 12.9 6.5 14 C2.7 12.9 0 10.3 0 6.6 V2.4 Z" fill={color} />
  </svg>
);

export const QuestionIcon = ({ s }: { s: number }) => (
  <div style={{ width: 15 * s, height: 13 * s, borderRadius: 3 * s, background: T3.warning, display: "flex", alignItems: "center",
    justifyContent: "center", fontFamily: sans, fontWeight: 700, fontSize: 9.5 * s, color: "#000" }}>?</div>
);

const amberCard = (s: number): CSSProperties => ({
  borderRadius: 10 * s,
  border: `${1 * s}px solid rgba(250,191,36,0.32)`,
  background: "rgba(250,191,36,0.075)",
  padding: 11 * s,
  display: "flex",
  flexDirection: "column",
  gap: 9 * s,
});

const pill = (s: number, strong = false, pressed = 0): CSSProperties => ({
  fontFamily: sans,
  fontWeight: 600,
  fontSize: 11.5 * s,
  color: T3.fg,
  padding: `${5 * s}px ${11 * s}px`,
  borderRadius: 7 * s,
  background: strong ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
  border: `${1 * s}px solid ${T3.borderStrong}`,
  transform: `scale(${1 - pressed * 0.06})`,
  display: "flex",
  alignItems: "center",
  gap: 6 * s,
});

/** The approval card, as the notch shows a shell command. `approved` 0…1 turns it into the green confirmation. */
export const ApprovalCard = ({ s, session, command, pressed = 0, approved = 0 }: {
  s: number; session: string; command: string; pressed?: number; approved?: number;
}) => (
  <div style={{ position: "relative" }}>
    <div style={{ ...amberCard(s), opacity: 1 - approved }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7 * s }}>
        <Shield s={s} color={T3.warning} />
        <span style={{ fontFamily: sans, fontWeight: 700, fontSize: 12.5 * s, color: T3.fg }}>Shell approval</span>
        <span style={{ marginLeft: "auto", fontFamily: sans, fontSize: 11 * s, color: T3.muted }}>{session}</span>
      </div>
      <div style={{ fontFamily: mono, fontSize: 12 * s, color: T3.fg, background: "rgba(0,0,0,0.55)",
        border: `${1 * s}px solid ${T3.border}`, borderRadius: 7 * s, padding: `${8 * s}px ${10 * s}px` }}>
        {command}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 7 * s }}>
        <div style={pill(s)}>Deny</div>
        <div style={pill(s, true, pressed)}>
          Approve <span style={{ color: T3.muted, fontWeight: 500 }}>⌘↵</span>
        </div>
      </div>
    </div>
    {approved > 0 ? (
      <div style={{ position: "absolute", inset: 0, borderRadius: 10 * s, border: `${1 * s}px solid rgba(51,212,153,0.4)`,
        background: "rgb(9,24,19)", display: "flex", alignItems: "center", justifyContent: "center", gap: 9 * s,
        opacity: approved, transform: `scale(${mix(0.96, 1, approved)})` }}>
        <Check s={s} />
        <span style={{ fontFamily: sans, fontWeight: 700, fontSize: 14 * s, color: T3.success }}>Approved</span>
      </div>
    ) : null}
  </div>
);

export const Check = ({ s, size = 22 }: { s: number; size?: number }) => (
  <div style={{ width: size * s, height: size * s, borderRadius: 99, border: `${1.5 * s}px solid ${T3.success}`,
    display: "flex", alignItems: "center", justifyContent: "center" }}>
    <svg width={size * 0.5 * s} height={size * 0.5 * s} viewBox="0 0 12 12">
      <path d="M1.5 6.5 L4.8 9.5 L10.5 2.5" stroke={T3.success} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

/** The question card `notch_ask` raises. `picked` is the index of the chosen option, once chosen. */
export const AskCard = ({ s, question, options, picked, pressed = 0 }: {
  s: number; question: string; options: { label: string; detail: string }[]; picked?: number; pressed?: number;
}) => (
  <div style={amberCard(s)}>
    <div style={{ display: "flex", alignItems: "center", gap: 7 * s }}>
      <QuestionIcon s={s} />
      <span style={{ fontFamily: sans, fontWeight: 700, fontSize: 12.5 * s, color: T3.fg }}>Needs input</span>
      <span style={{ marginLeft: "auto", fontFamily: mono, fontSize: 10.5 * s, color: T3.muted }}>notch_ask</span>
    </div>
    <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 13 * s, color: T3.fg }}>{question}</div>
    {options.map((option, i) => {
      const on = picked === i;
      return (
        <div key={option.label} style={{ display: "flex", alignItems: "center", gap: 10 * s, padding: `${8 * s}px ${10 * s}px`,
          borderRadius: 8 * s, border: `${1 * s}px solid ${on ? "rgba(250,191,36,0.6)" : T3.border}`,
          background: on ? "rgba(250,191,36,0.12)" : "rgba(255,255,255,0.03)",
          transform: `scale(${on ? 1 - pressed * 0.03 : 1})` }}>
          <div style={{ width: 14 * s, height: 14 * s, borderRadius: 99, border: `${1.5 * s}px solid ${on ? T3.warning : T3.muted}`,
            display: "flex", alignItems: "center", justifyContent: "center" }}>
            {on ? <div style={{ width: 7 * s, height: 7 * s, borderRadius: 99, background: T3.warning }} /> : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 1 * s }}>
            <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 12.5 * s, color: T3.fg }}>{option.label}</span>
            <span style={{ fontFamily: sans, fontSize: 11 * s, color: T3.muted }}>{option.detail}</span>
          </div>
          <span style={{ marginLeft: "auto", fontFamily: sans, fontSize: 10.5 * s, color: T3.faint }}>{i + 1}</span>
        </div>
      );
    })}
  </div>
);

export type Session = {
  id: string;
  title: string;
  kind: "claude" | "codex";
  project: string;
  status: "waiting" | "running" | "done" | "idle";
  tag: keyof typeof TAG;
};

const statusOf = (session: Session) => {
  switch (session.status) {
    case "waiting": return { text: "Needs approval", color: T3.warning, dot: T3.warning };
    case "running": return { text: "Running", color: T3.muted, dot: T3.running };
    case "done": return { text: "Done", color: T3.muted, dot: T3.success };
    case "idle": return { text: "2h", color: T3.faint, dot: undefined };
  }
};

export const ROW_H = 46;

/** A row in the sessions list, with the tag's thin color edge once `edge` is on. */
export const SessionRow = ({ s, session, edge = 0 }: { s: number; session: Session; edge?: number }) => {
  const status = statusOf(session);
  return (
    <div style={{ position: "relative", height: ROW_H * s, borderRadius: 10 * s, background: "rgb(13,13,14)",
      border: `${1 * s}px solid ${T3.border}`, display: "flex", alignItems: "center", gap: 9 * s, padding: `0 ${11 * s}px`,
      boxSizing: "border-box" }}>
      <div style={{ position: "absolute", left: 3 * s, top: 10 * s, bottom: 10 * s, width: 3 * s, borderRadius: 9,
        background: TAG[session.tag], opacity: edge, transform: `scaleY(${edge})` }} />
      <ProviderBadge kind={session.kind} s={s} size={24} />
      <div style={{ display: "flex", flexDirection: "column", gap: 2 * s, minWidth: 0 }}>
        <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 13 * s, color: T3.fg, whiteSpace: "nowrap" }}>{session.title}</span>
        <span style={{ fontFamily: sans, fontSize: 11 * s, color: T3.faint, whiteSpace: "nowrap" }}>
          {session.kind === "claude" ? "Claude Code" : "Codex"} · {session.project}
        </span>
      </div>
      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5 * s }}>
        {status.dot ? <Dot color={status.dot} s={s} /> : null}
        <span style={{ fontFamily: sans, fontWeight: 500, fontSize: 11 * s, color: status.color }}>{status.text}</span>
      </div>
    </div>
  );
};

export const GROUP_H = 24;

export const GroupHeader = ({ s, name, color, count, note, noteColor, opacity = 1 }: {
  s: number; name: string; color: string; count: number; note?: string; noteColor?: string; opacity?: number;
}) => (
  <div style={{ height: GROUP_H * s, display: "flex", alignItems: "center", gap: 7 * s, padding: `0 ${4 * s}px`, opacity }}>
    <svg width={8 * s} height={8 * s} viewBox="0 0 8 8" style={{ transform: "rotate(90deg)" }}>
      <path d="M2.5 1 L6 4 L2.5 7" stroke={T3.faint} strokeWidth={1.6} fill="none" strokeLinecap="round" />
    </svg>
    <Dot color={color} s={s} size={8} />
    <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 11.5 * s, color: T3.fg }}>{name}</span>
    <span style={{ fontFamily: sans, fontWeight: 500, fontSize: 11 * s, color: T3.faint }}>{count}</span>
    {note ? (
      <span style={{ display: "flex", alignItems: "center", gap: 4 * s, marginLeft: 2 * s, fontFamily: sans, fontSize: 11 * s,
        color: noteColor }}>
        <Dot color={noteColor ?? T3.faint} s={s} size={5} /> {note}
      </span>
    ) : null}
  </div>
);

export const TagChip = ({ s, name, color, count, selected = false, style }: {
  s: number; name: string; color?: string; count?: number; selected?: boolean; style?: CSSProperties;
}) => (
  <div style={{ display: "flex", alignItems: "center", gap: 5 * s, height: 22 * s, padding: `0 ${9 * s}px`, borderRadius: 99,
    background: selected ? T3.fillHover : T3.fill, border: `${1 * s}px solid ${selected ? T3.borderStrong : T3.border}`,
    fontFamily: sans, fontWeight: 500, fontSize: 11 * s, color: selected ? T3.fg : T3.muted, whiteSpace: "nowrap", ...style }}>
    {color ? <Dot color={color} s={s} size={7} /> : null}
    {name}
    {count ? <span style={{ color: T3.faint }}>{count}</span> : null}
  </div>
);

/** The pointer, with a ring when it clicks. */
export const Cursor = ({ x, y, s, click = 0 }: { x: number; y: number; s: number; click?: number }) => (
  <div style={{ position: "absolute", left: x, top: y, pointerEvents: "none" }}>
    {click > 0 && click < 1 ? (
      <div style={{ position: "absolute", left: -18 * s, top: -18 * s, width: 36 * s, height: 36 * s, borderRadius: 99,
        border: `${2 * s}px solid rgba(255,255,255,${0.8 * (1 - click)})`, transform: `scale(${0.4 + click * 0.9})` }} />
    ) : null}
    <svg width={17 * s} height={24 * s} viewBox="0 0 17 24" style={{ filter: `drop-shadow(0 ${2 * s}px ${3 * s}px rgba(0,0,0,0.35))` }}>
      <path d="M1 1 L1 19.5 L5.6 15.3 L8.6 22.4 L11.6 21.1 L8.7 14.2 L15 14.2 Z" fill="#000" stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" />
    </svg>
  </div>
);

// MARK: terminal

export type Span = { text: string; color?: string; bold?: boolean };
export type Line = { at: number; spans: Span[]; type?: number };

/** A terminal window. Each line types in from `at` (seconds, on the caller's clock) over `type` seconds. */
export const Terminal = ({ s, t, title, lines, width, height, children }: {
  s: number; t: number; title: string; lines: Line[]; width: number; height: number; children?: ReactNode;
}) => (
  <div style={{ width: width * s, height: height * s, borderRadius: 12 * s, background: "rgb(20,21,26)",
    border: `${1 * s}px solid rgba(255,255,255,0.12)`, boxShadow: `0 ${24 * s}px ${60 * s}px rgba(10,12,20,0.28)`,
    overflow: "hidden", display: "flex", flexDirection: "column" }}>
    <div style={{ height: 28 * s, display: "flex", alignItems: "center", gap: 7 * s, padding: `0 ${11 * s}px`,
      background: "rgb(30,31,37)", borderBottom: `${1 * s}px solid rgba(255,255,255,0.06)`, position: "relative" }}>
      {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
        <div key={c} style={{ width: 11 * s, height: 11 * s, borderRadius: 99, background: c }} />
      ))}
      <span style={{ position: "absolute", left: 0, right: 0, textAlign: "center", fontFamily: sans, fontWeight: 500,
        fontSize: 11.5 * s, color: "rgb(150,152,160)" }}>{title}</span>
    </div>
    <div style={{ padding: `${12 * s}px ${14 * s}px`, display: "flex", flexDirection: "column", gap: 6 * s, flex: 1 }}>
      {lines.filter((line) => t >= line.at).map((line, i) => {
        const total = line.spans.reduce((n, span) => n + span.text.length, 0);
        let shown = Math.ceil(total * ease(t, line.at, line.at + (line.type ?? 0.35)));
        return (
          <div key={i} style={{ fontFamily: mono, fontSize: 12.5 * s, lineHeight: 1.35, whiteSpace: "pre", color: "rgb(220,222,228)" }}>
            {line.spans.map((span, j) => {
              const text = span.text.slice(0, Math.max(0, shown));
              shown -= span.text.length;
              return <span key={j} style={{ color: span.color, fontWeight: span.bold ? 600 : 400 }}>{text}</span>;
            })}
          </div>
        );
      })}
      {children}
    </div>
  </div>
);

export const TERM = {
  prompt: "rgb(122,162,247)",
  dim: "rgb(120,124,136)",
  tool: "rgb(217,119,87)",
  ok: "rgb(80,200,140)",
  add: "rgb(80,200,140)",
  amber: "rgb(250,191,36)",
};
