import { useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useDelayRender, useVideoConfig } from "remotion";
import { NoReactInternals } from "remotion/no-react";
import { ThreeCanvas } from "@remotion/three";
import * as THREE from "three";
import { EndCard } from "./EndCard";
import { Scene } from "./Scene";
import type { Key } from "./three/cameraPath";
import { DURATION, FPS, HEIGHT, PALETTE, WIDTH, type FilmProps } from "./config";

const SCREEN = staticFile("screen.mp4");
const MUSIC = staticFile("music.mp3");
const END_CARD_START = 27.4 * FPS;

/** The screen texture: this frame of screen.mp4, decoded off-thread by Remotion, then a Three render once it is in. */
/** `src` and `keys` let other films reuse the laptop with their own screen video and camera moves. */
export const Display = ({ dof, src = SCREEN, keys }: FilmProps & { src?: string; keys?: Key[] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const advance = useThree((s) => s.advance);
  const { delayRender, continueRender } = useDelayRender();
  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    // Same size as the decoded frames: a texture's storage is fixed once uploaded.
    c.width = 2940;
    c.height = 1912;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }, []);
  useLayoutEffect(() => {
    const hold = delayRender(`screen frame ${frame}`, { retries: 3, timeoutInMilliseconds: 60000 });
    const frameURL = NoReactInternals.getOffthreadVideoSource({
      currentTime: frame / fps,
      src,
      transparent: false,
      toneMapped: false,
    });
    const img = new Image();
    img.crossOrigin = "anonymous";
    let live = true;
    img.src = frameURL;
    img
      .decode()
      .then(() => {
        if (!live) return;
        texture.dispose();
        texture.image = img;
        texture.needsUpdate = true;
        advance(performance.now());
      })
      .catch(() => undefined)
      .finally(() => continueRender(hold));
    return () => {
      live = false;
    };
  }, [frame, fps, src, texture, advance, delayRender, continueRender]);
  return <Scene screen={texture} dof={dof} keys={keys} />;
};

export const Film = ({ hasMusic, dof }: FilmProps) => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [0, 18], [1, 0], { extrapolateRight: "clamp" });
  // The text sits on the left, so the pull-back leaves the laptop on the right of the frame.
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.canvas }}>
      <ThreeCanvas
        width={WIDTH}
        height={HEIGHT}
        shadows="soft"
        gl={{ antialias: true, toneMapping: THREE.NoToneMapping, preserveDrawingBuffer: true }}
        camera={{ fov: 27, near: 0.5, far: 900, position: [0, 20, 60] }}
      >
        <Display hasMusic={hasMusic} dof={dof} />
      </ThreeCanvas>
      <EndCard start={END_CARD_START} />
      <AbsoluteFill style={{ backgroundColor: PALETTE.canvas, opacity: fadeIn, pointerEvents: "none" }} />
      {hasMusic ? (
        <Audio
          src={MUSIC}
          volume={(f) =>
            interpolate(f, [0, 30, DURATION - 60, DURATION - 1], [0, 0.9, 0.9, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      ) : null}
    </AbsoluteFill>
  );
};
