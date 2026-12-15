// What the 3D laptop's display shows, rendered as its own video (2940 x 1912, the 1470 x 956 pt display at 2x) and
// then mapped onto the model. The opening shows the terminal at work under a running notch; the closing shows the
// sessions grouped under their tags.
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Notch, Terminal, T3, Wings } from "./kit";
import { panelHeight, PANEL, SessionsPanel } from "./Chapters";
import { LINES, T, TERMINAL_TITLE } from "./story";

const S = 2;
const WALL = 956 / 600;

export const LaptopScreen = ({ variant }: { variant: "hook" | "end" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  return (
    <AbsoluteFill style={{ background: "#9fb6d6" }}>
      {/* The wallpaper image is only painted in its top 600 pt; scale that part up to fill the display. */}
      <Img src={staticFile("launch/desktop.png")} style={{ position: "absolute", top: 0, left: (2940 - 2940 * WALL) / 2,
        width: 2940 * WALL, height: 1912 * WALL }} />
      {variant === "hook" ? (
        <>
          <div style={{ position: "absolute", left: (735 - 260) * S, top: 150 * S }}>
            <Terminal s={S} t={t} title={TERMINAL_TITLE} lines={LINES.filter((line) => line.at < T.bash)} width={520} height={300} />
          </div>
          <Notch s={S} w={250} h={32} radius={14}>
            <Wings s={S} w={250} kind="claude" tint={T3.running} />
          </Notch>
        </>
      ) : (
        <Notch s={S} w={PANEL.w} h={panelHeight(1)} radius={22}>
          <SessionsPanel t={T.regroup + 1.5} regroup={1} s={S} />
        </Notch>
      )}
    </AbsoluteFill>
  );
};
