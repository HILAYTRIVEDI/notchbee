import { Composition } from "remotion";
import { Film } from "./Film";
import { DURATION, FPS, HEIGHT, WIDTH, type FilmProps } from "./config";

export const Root = () => (
  <Composition
    id="Film"
    component={Film}
    durationInFrames={DURATION}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    defaultProps={{ hasMusic: false } satisfies FilmProps}
  />
);
