import { Composition } from "remotion";
import { Film } from "./Film";
import { DURATION, FPS, HEIGHT, WIDTH, type FilmProps } from "./config";
import { LaptopScreen } from "./launch/LaptopScreen";
import { Launch, type LaunchProps } from "./launch/Launch";
import { LAUNCH } from "./launch/story";
import { Launch130, LAUNCH130, type Launch130Props } from "./explainer/Launch130";

export const Root = () => (
  <>
  <Composition
    id="Film"
    component={Film}
    durationInFrames={DURATION}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    defaultProps={{ hasMusic: false } satisfies FilmProps}
  />
  <Composition
    id="Launch"
    component={Launch130}
    durationInFrames={LAUNCH130.seconds * LAUNCH130.fps}
    fps={LAUNCH130.fps}
    width={LAUNCH130.width}
    height={LAUNCH130.height}
    defaultProps={{ hasMusic: false } satisfies Launch130Props}
  />
  <Composition
    id="Launch3D"
    component={Launch}
    durationInFrames={LAUNCH.seconds * LAUNCH.fps}
    fps={LAUNCH.fps}
    width={LAUNCH.width}
    height={LAUNCH.height}
    defaultProps={{ hasMusic: false } satisfies LaunchProps}
  />
  <Composition id="LaptopHook" component={LaptopScreen} durationInFrames={Math.round(4.6 * LAUNCH.fps)} fps={LAUNCH.fps}
    width={2940} height={1912} defaultProps={{ variant: "hook" as const }} />
  <Composition id="LaptopEnd" component={LaptopScreen} durationInFrames={Math.round(6.7 * LAUNCH.fps)} fps={LAUNCH.fps}
    width={2940} height={1912} defaultProps={{ variant: "end" as const }} />
  </>
);
