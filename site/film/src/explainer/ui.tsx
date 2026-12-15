// The explainer template: a light lavender canvas with diagonal light streaks, heavy condensed headlines that blur in
// line by line at the bottom left, and UI that moves on and off without cuts. Videos in this style are a script of
// beats (see Launch130.tsx); these are the pieces they are drawn with. Sizes are in pixels on a 1920 x 1080 frame.
import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, continueRender, delayRender, staticFile } from "remotion";
import { ease, mix, mono, pop, sans, T3 } from "../launch/kit";

// MARK: type

// Archivo's variable font, at a narrow width and a heavy weight: the condensed grotesque the style calls for.
export const condensed = "ArchivoExplainer";
if (typeof document !== "undefined" && ![...document.fonts].some((f) => f.family === condensed)) {
  const handle = delayRender("Loading Archivo");
  const face = new FontFace(condensed, `url(${staticFile("fonts/archivo-variable.woff2")}) format("woff2")`, {
    weight: "100 900",
    stretch: "62% 125%",
  });
  face.load().then((loaded) => {
    document.fonts.add(loaded);
    continueRender(handle);
  }, (error) => {
    console.error(error);
    continueRender(handle);
  });
}

export const INK = "#0b0d14";
export const BLUE = "#3f63f3";
export const CANVAS = "#e9ecf6";

/** A headline is a run of lines that blur in one at a time, then leave together. Words in `accent` turn blue. */
export type Headline = { from: number; to: number; lines: { text: string; at?: number }[]; accent?: string };

const HEAD = { left: 118, bottom: 118, size: 104 };

export const Headlines = ({ t, items }: { t: number; items: Headline[] }) => (
  <>
    {items.map((headline) => {
      if (t < headline.from - 0.05 || t > headline.to + 0.45) return null;
      const out = ease(t, headline.to, headline.to + 0.4);
      return (
        <div key={headline.from} style={{ position: "absolute", left: HEAD.left, bottom: HEAD.bottom, display: "flex",
          flexDirection: "column", opacity: 1 - out, filter: `blur(${out * 16}px)`, transform: `translateY(${-14 * out}px)` }}>
          {headline.lines.map((line, i) => {
            const at = line.at ?? headline.from + i * 0.12;
            const p = ease(t, at, at + 0.42);
            return (
              <div key={i} style={{ fontFamily: condensed, fontWeight: 800, fontStretch: "74%", fontSize: HEAD.size,
                lineHeight: 0.94, letterSpacing: "-0.022em", color: INK, whiteSpace: "pre", opacity: p,
                filter: `blur(${(1 - p) * 14}px)`, transform: `translateY(${(1 - p) * 22}px)` }}>
                {accented(line.text, headline.accent)}
              </div>
            );
          })}
        </div>
      );
    })}
  </>
);

const accented = (text: string, accent?: string) => {
  if (!accent || !text.includes(accent)) return text;
  const [before, after] = text.split(accent);
  return <>{before}<span style={{ color: BLUE }}>{accent}</span>{after}</>;
};

// MARK: canvas

/** The lavender canvas, with long translucent streaks raking across the right side and drifting slowly. */
export const Canvas = ({ t, children }: { t: number; children?: ReactNode }) => {
  const drift = t * 6;
  const streak = (x: number, width: number, opacity: number, light = false) => (
    <div style={{ position: "absolute", left: x - drift, top: -400, width, height: 2200,
      transform: "rotate(24deg)", transformOrigin: "top left", opacity,
      background: light
        ? "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.9) 45%, rgba(255,255,255,0))"
        : "linear-gradient(90deg, rgba(120,146,230,0), rgba(120,146,230,0.75) 55%, rgba(146,168,238,0.35))" }} />
  );
  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, #f1f3f9 0%, ${CANVAS} 55%, #e2e6f4 100%)`, overflow: "hidden" }}>
      {streak(1480, 520, 0.55)}
      {streak(1730, 42, 0.9, true)}
      {streak(1800, 260, 0.75)}
      {streak(2080, 60, 0.8, true)}
      {streak(2150, 700, 0.6)}
      <AbsoluteFill style={{ background: "radial-gradient(1100px 700px at 30% 40%, rgba(241,243,249,0.85), rgba(241,243,249,0) 70%)" }} />
      {children}
    </AbsoluteFill>
  );
};

// MARK: windows

/** An agent's window, light or dark, with no product logo: a title, the task, a few lines of output and a status. */
export type AgentWindow = {
  x: number; y: number; at: number; dark?: boolean; title: string; task: string; status: string; statusColor?: string;
  code?: string[];
};

const LIGHTS = ["#ff5f57", "#febc2e", "#28c840"];

export const Window = ({ w, t, width = 400, height = 232, out = 0 }: { w: AgentWindow; t: number; width?: number; height?: number; out?: number }) => {
  const p = ease(t, w.at, w.at + 0.45);
  const dark = !!w.dark;
  const fg = dark ? "rgb(228,230,236)" : "#1a1d26";
  const faint = dark ? "rgba(255,255,255,0.1)" : "rgba(10,12,20,0.08)";
  return (
    <div style={{ position: "absolute", left: w.x, top: w.y, width, height, borderRadius: 14, overflow: "hidden",
      background: dark ? "rgb(22,23,28)" : "#ffffff", border: `1px solid ${dark ? "rgba(255,255,255,0.1)" : "rgba(10,12,20,0.08)"}`,
      boxShadow: "0 24px 60px rgba(30,40,80,0.16), 0 2px 6px rgba(30,40,80,0.06)", opacity: p * (1 - out),
      filter: `blur(${(1 - p) * 10 + out * 14}px)`, transform: `translateY(${(1 - p) * 26}px) scale(${mix(0.96, 1, p)})` }}>
      <div style={{ height: 34, display: "flex", alignItems: "center", gap: 7, padding: "0 13px",
        borderBottom: `1px solid ${faint}` }}>
        {LIGHTS.map((c) => <div key={c} style={{ width: 11, height: 11, borderRadius: 99, background: dark ? c : "rgba(10,12,20,0.14)" }} />)}
        <span style={{ marginLeft: 8, fontFamily: sans, fontWeight: 600, fontSize: 14, color: fg }}>{w.title}</span>
      </div>
      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ alignSelf: "flex-start", fontFamily: sans, fontWeight: 600, fontSize: 14, color: fg, padding: "5px 10px",
          borderRadius: 7, background: dark ? "rgba(255,255,255,0.08)" : "rgba(10,12,20,0.05)" }}>{w.task}</div>
        {w.code
          ? w.code.map((line, i) => (
            <div key={i} style={{ fontFamily: mono, fontSize: 13, color: i === 0 ? "rgb(122,162,247)" : dark ? "rgb(160,164,176)" : "#5b6172",
              whiteSpace: "pre" }}>{line}</div>
          ))
          : [0.92, 0.78, 0.6].map((f, i) => (
            <div key={i} style={{ height: 9, width: `${f * 100}%`, borderRadius: 9, background: faint }} />
          ))}
      </div>
      <div style={{ position: "absolute", left: 16, bottom: 13, display: "flex", alignItems: "center", gap: 7, fontFamily: sans,
        fontSize: 13, fontWeight: 500, color: dark ? "rgb(150,154,166)" : "#6a7083" }}>
        <div style={{ width: 7, height: 7, borderRadius: 99, background: w.statusColor ?? "#9aa3b8",
          opacity: 0.55 + 0.45 * Math.abs(Math.sin(t * 4 + w.x)) }} />
        {w.status}
      </div>
    </div>
  );
};

// MARK: callouts

/** A speech bubble that pops in with a tail on its lower left. */
export const Bubble = ({ x, y, at, t, text, out = 0 }: { x: number; y: number; at: number; t: number; text: string; out?: number }) => {
  const p = ease(t, at, at + 0.3);
  if (p <= 0) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: p * (1 - out), transformOrigin: "bottom left",
      transform: `scale(${pop(t, at, at + 0.38)})`, filter: `blur(${out * 12}px)` }}>
      <div style={{ position: "relative", padding: "13px 20px", borderRadius: 18, background: "#fff", fontFamily: condensed,
        fontWeight: 800, fontStretch: "80%", fontSize: 34, letterSpacing: "-0.01em", color: INK, whiteSpace: "nowrap",
        boxShadow: "0 16px 40px rgba(30,40,80,0.18)" }}>
        {text}
        <svg width={22} height={16} viewBox="0 0 22 16" style={{ position: "absolute", left: 22, bottom: -13 }}>
          <path d="M0 0 H22 L4 16 Z" fill="#fff" />
        </svg>
      </div>
    </div>
  );
};

/** A big counter that rolls between values at the given times. */
export const Counter = ({ x, y, t, label, steps, out = 0 }: {
  x: number; y: number; t: number; label: string; steps: { at: number; value: number }[]; out?: number;
}) => {
  const shown = ease(t, steps[0].at - 0.2, steps[0].at + 0.15);
  if (shown <= 0) return null;
  let value = steps[0].value;
  let bump = 0;
  for (let i = 1; i < steps.length; i++) {
    const p = ease(t, steps[i].at, steps[i].at + 0.35);
    if (p > 0) value = Math.round(mix(steps[i - 1].value, steps[i].value, p));
    bump = Math.max(bump, 1 - Math.abs(t - steps[i].at - 0.18) / 0.18);
  }
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: shown * (1 - out), filter: `blur(${(1 - shown) * 10 + out * 14}px)` }}>
      <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 24, color: "#4a5066" }}>{label}</div>
      <div style={{ fontFamily: condensed, fontWeight: 800, fontStretch: "74%", fontSize: 190, lineHeight: 0.9, color: INK,
        letterSpacing: "-0.03em", transform: `scale(${1 + Math.max(0, bump) * 0.06})`, transformOrigin: "left center" }}>{value}</div>
    </div>
  );
};

/** A keyboard key, pressed while `press` is near 1. */
export const Keycap = ({ label, press = 0, opacity = 1 }: { label: string; press?: number; opacity?: number }) => (
  <div style={{ width: 64, height: 60, borderRadius: 12, background: "#fff", border: "1px solid rgba(10,12,20,0.1)",
    boxShadow: `0 ${mix(6, 1, press)}px 0 rgba(10,12,20,0.12), 0 12px 28px rgba(30,40,80,0.12)`,
    transform: `translateY(${press * 5}px)`, display: "flex", alignItems: "center", justifyContent: "center",
    fontFamily: sans, fontWeight: 600, fontSize: 28, color: INK, opacity }}>{label}</div>
);

/** A white feature pill. `glyph` is a small monochrome mark drawn in front of the label. */
export const Pill = ({ label, glyph, dark = false, style }: { label: string; glyph?: ReactNode; dark?: boolean; style?: CSSProperties }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, height: 58, padding: "0 24px", borderRadius: 99,
    background: dark ? INK : "#fff", color: dark ? "#fff" : INK, fontFamily: sans, fontWeight: 600, fontSize: 24,
    boxShadow: "0 12px 30px rgba(30,40,80,0.12)", border: dark ? "none" : "1px solid rgba(10,12,20,0.06)", whiteSpace: "nowrap", ...style }}>
    {glyph}
    {label}
  </div>
);

// MARK: brand

/** The site's notch mark: the black notch with its comet-blue edge. */
export const NotchMark = ({ width }: { width: number }) => (
  <svg width={width} height={(width * 16) / 28} viewBox="0 0 28 16">
    <defs>
      <linearGradient id="explainer-comet" x1="0" x2="1">
        <stop offset="0" stopColor="#73a8fd" />
        <stop offset="1" stopColor="#9e73ff" />
      </linearGradient>
    </defs>
    <path d="M1 1.5 C3 1.5 4 2.5 4 4.5 V9.5 Q4 14.5 9 14.5 H19 Q24 14.5 24 9.5 V4.5 C24 2.5 25 1.5 27 1.5 Z" fill="#000" />
    <path d="M4 4.5 V9.5 Q4 14.5 9 14.5 H19 Q24 14.5 24 9.5 V4.5" fill="none" stroke="url(#explainer-comet)" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** A small cartoon bee, wings beating with time, facing right. */
export const Bee = ({ size, t, tilt = 0 }: { size: number; t: number; tilt?: number }) => {
  const flap = Math.sin(t * 60) * 0.5 + 0.5;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ transform: `rotate(${tilt}deg)`, overflow: "visible" }}>
      <ellipse cx={44} cy={30} rx={15} ry={mix(22, 12, flap)} fill="rgba(220,232,255,0.85)" stroke="#0b0d14" strokeWidth={3}
        transform={`rotate(${mix(-30, -5, flap)} 44 50)`} />
      <ellipse cx={58} cy={30} rx={13} ry={mix(19, 10, flap)} fill="rgba(236,242,255,0.9)" stroke="#0b0d14" strokeWidth={3}
        transform={`rotate(${mix(25, 5, flap)} 58 50)`} />
      <clipPath id="bee-body"><ellipse cx={50} cy={60} rx={30} ry={22} /></clipPath>
      <ellipse cx={50} cy={60} rx={30} ry={22} fill="#ffc531" />
      <g clipPath="url(#bee-body)">
        <rect x={30} y={30} width={9} height={60} fill="#0b0d14" />
        <rect x={47} y={30} width={9} height={60} fill="#0b0d14" />
      </g>
      <ellipse cx={50} cy={60} rx={30} ry={22} fill="none" stroke="#0b0d14" strokeWidth={3.5} />
      <path d="M19 60 L10 64 L19 66 Z" fill="#0b0d14" />
      <circle cx={78} cy={56} r={14} fill="#0b0d14" />
      <circle cx={83} cy={52} r={4} fill="#fff" />
      <path d="M80 43 Q84 32 92 30" stroke="#0b0d14" strokeWidth={3} fill="none" strokeLinecap="round" />
      <circle cx={92} cy={30} r={3.5} fill="#0b0d14" />
    </svg>
  );
};

/** The glow under a working notch: a soft blue line that breathes. */
export const Glow = ({ width, top, t, color = "#5b7cff", opacity = 1 }: { width: number; top: number; t: number; color?: string; opacity?: number }) => (
  <div style={{ position: "absolute", left: "50%", top, width, height: 10, transform: "translateX(-50%)", borderRadius: 99,
    background: `linear-gradient(90deg, transparent, ${color} 25%, ${color} 75%, transparent)`,
    filter: "blur(7px)", opacity: opacity * (0.7 + 0.3 * Math.sin(t * 5)) }} />
);

export { T3 };
