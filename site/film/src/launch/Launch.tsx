// The 1.3.0 launch film, "Every agent. One notch.": 30 s at 1920 x 1080.
//   0–4 s    3D: the camera pushes in on the laptop; a terminal agent works under the notch
//   4–24 s   2D chapters: terminal approvals, notch_ask, session tags (Chapters.tsx)
//   24–30 s  3D: the sessions grouped on the laptop, a pull-back, and the end card
import { ThreeCanvas } from "@remotion/three";
import * as THREE from "three";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Display } from "../Film";
import { K, type Key } from "../three/cameraPath";
import { Chapters } from "./Chapters";
import { display, ease, sans, SITE } from "./kit";
import { LAUNCH, T, VERSION } from "./story";
import { SFX } from "./sounds";

export type LaunchProps = { hasMusic: boolean; dof?: boolean };

// sx, sy: cm from the notch centre on the screen (right, down); dist; az; el; fov; depth-of-field range.
const HOOK_KEYS: Key[] = [
  K(0.0, 0, 9.5, 92, -9, 17, 27, 40),
  K(2.6, 0, 6.2, 44, -3, 13, 27, 16),
  K(4.4, 0, 5.4, 29, 0, 10, 27, 10),
];
const END_KEYS: Key[] = [
  K(0.0, 0, 4.8, 31, 7, 11, 27, 11),
  K(0.6, 0, 4.8, 31, 7, 11, 27, 11),
  K(2.2, 0, 5.4, 38, 2, 14, 27, 13),
  K(4.4, -9.5, 11.5, 104, -27, 20, 27, 90),
  K(6.6, -9.7, 11.6, 106, -27.5, 20, 27, 90),
];

const END_FROM = 23.4;

const Laptop = ({ src, keys, dof }: { src: string; keys: Key[]; dof?: boolean }) => (
  <ThreeCanvas
    width={LAUNCH.width}
    height={LAUNCH.height}
    shadows="soft"
    gl={{ antialias: true, toneMapping: THREE.NoToneMapping, preserveDrawingBuffer: true }}
    camera={{ fov: 27, near: 0.5, far: 900, position: [0, 20, 60] }}
  >
    <Display hasMusic={false} dof={dof} src={src} keys={keys} />
  </ThreeCanvas>
);

const EndCard = ({ t }: { t: number }) => {
  const title = ease(t, T.endCard, T.endCard + 0.9);
  const name = ease(t, T.endCard + 0.45, T.endCard + 1.3);
  const line = ease(t, T.endCard + 0.8, T.endCard + 1.6);
  return (
    <AbsoluteFill style={{ justifyContent: "center", paddingLeft: 150 }}>
      <div style={{ opacity: title, transform: `translateY(${(1 - title) * 24}px)`, fontFamily: display, fontWeight: 600,
        fontSize: 104, lineHeight: 1, letterSpacing: "-0.05em", color: SITE.ink }}>
        Every agent.
        <br />
        <span style={{ background: `linear-gradient(90deg, ${SITE.cometA}, ${SITE.cometB})`, WebkitBackgroundClip: "text",
          color: "transparent" }}>One notch.</span>
      </div>
      <div style={{ marginTop: 34, opacity: name, transform: `translateY(${(1 - name) * 16}px)`, display: "flex", alignItems: "baseline",
        gap: 14, fontFamily: display, fontWeight: 600, fontSize: 46, letterSpacing: "-0.03em", color: SITE.ink }}>
        Notchbee <span style={{ fontSize: 30, color: SITE.slate }}>{VERSION}</span>
      </div>
      <div style={{ marginTop: 10, opacity: line, transform: `translateY(${(1 - line) * 12}px)`, fontFamily: sans, fontWeight: 500,
        fontSize: 28, color: SITE.slate }}>
        Free and open source for macOS
      </div>
    </AbsoluteFill>
  );
};

export const Launch = ({ hasMusic, dof }: LaunchProps) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const hookOut = ease(t, T.chaptersIn, T.chaptersIn + 0.4, "inOut");
  const chapters = ease(t, T.chaptersIn, T.chaptersIn + 0.4) * (1 - ease(t, T.chaptersOut, T.chaptersOut + 0.4, "inOut"));
  const endIn = ease(t, T.chaptersOut, T.chaptersOut + 0.4, "inOut");
  const fadeIn = interpolate(frame, [0, 15], [1, 0], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ backgroundColor: SITE.canvas }}>
      {t < T.chaptersIn + 0.45 ? (
        <AbsoluteFill style={{ opacity: 1 - hookOut, transform: `scale(${1 + hookOut * 0.12})` }}>
          <Laptop src={staticFile("launch/screen-hook.mp4")} keys={HOOK_KEYS} dof={dof} />
        </AbsoluteFill>
      ) : null}
      {chapters > 0 ? (
        <AbsoluteFill style={{ opacity: chapters, transform: `scale(${1.04 - 0.04 * ease(t, T.chaptersIn, T.chaptersIn + 0.6)})` }}>
          <Chapters t={t} />
        </AbsoluteFill>
      ) : null}
      <Sequence from={Math.round(END_FROM * fps)}>
        <AbsoluteFill style={{ opacity: endIn }}>
          <Laptop src={staticFile("launch/screen-end.mp4")} keys={END_KEYS} dof={dof} />
        </AbsoluteFill>
      </Sequence>
      <EndCard t={t} />
      <AbsoluteFill style={{ backgroundColor: SITE.canvas, opacity: fadeIn, pointerEvents: "none" }} />

      {SFX.map((cue, i) => (
        <Sequence key={i} from={Math.round(cue.at * fps)} durationInFrames={Math.round(3 * fps)}>
          <Audio src={staticFile(`launch/sfx/${cue.sound}.wav`)} volume={cue.volume} />
        </Sequence>
      ))}
      {hasMusic ? (
        <Audio
          src={staticFile("launch/music.mp3")}
          volume={(f) => interpolate(f, [0, 20, durationInFrames - 60, durationInFrames - 1], [0, 0.7, 0.7, 0], {
            extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
        />
      ) : null}
    </AbsoluteFill>
  );
};
