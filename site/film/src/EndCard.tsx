import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/BricolageGrotesque";
import { loadFont as loadSans } from "@remotion/google-fonts/Geist";
import { FPS, PALETTE } from "./config";

const display = loadDisplay("normal", { weights: ["600", "700"], subsets: ["latin"] });
const sans = loadSans("normal", { weights: ["400", "500"], subsets: ["latin"] });

/** The closing card: the wordmark and a line, set in the site's fonts, over the pull-back. */
export const EndCard = ({ start }: { start: number }) => {
  const frame = useCurrentFrame();
  const t = (frame - start) / FPS;
  const ease = (a: number, b: number) =>
    interpolate(t, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: (x) => 1 - Math.pow(1 - x, 3) });
  const title = ease(0, 0.9);
  const line = ease(0.35, 1.25);
  return (
    <AbsoluteFill style={{ justifyContent: "center", paddingLeft: 150 }}>
      <div style={{ opacity: title, transform: `translateY(${(1 - title) * 22}px)` }}>
        <div
          style={{
            fontFamily: display.fontFamily,
            fontWeight: 600,
            fontSize: 118,
            letterSpacing: "-0.05em",
            lineHeight: 0.95,
            color: PALETTE.ink,
          }}
        >
          Notchbee
          <span
            style={{
              fontSize: 56,
              marginLeft: 22,
              letterSpacing: "-0.03em",
              background: `linear-gradient(90deg, ${PALETTE.cometA}, ${PALETTE.cometB})`,
              WebkitBackgroundClip: "text",
              color: "transparent",
            }}
          >
            1.1.0
          </span>
        </div>
      </div>
      <div
        style={{
          marginTop: 26,
          opacity: line,
          transform: `translateY(${(1 - line) * 16}px)`,
          fontFamily: sans.fontFamily,
          fontWeight: 500,
          fontSize: 34,
          letterSpacing: "-0.01em",
          color: PALETTE.slate,
        }}
      >
        Free and open source for macOS
      </div>
    </AbsoluteFill>
  );
};
