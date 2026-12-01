export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const DURATION_S = 30;
export const DURATION = DURATION_S * FPS;

// The recordings are 2x captures of a 1470 x 956 pt display. The hardware notch is 179 x 32 pt, centred.
export const SCREEN_PT = { w: 1470, h: 956 };
export const NOTCH_PT = { w: 179, h: 32 };

// The site's palette (site/src/app/globals.css).
export const PALETTE = {
  canvas: "#f3f5f9",
  surface: "#ffffff",
  ink: "#0a0c14",
  slate: "#586076",
  cometA: "#3d7bf7",
  cometB: "#7c5cf6",
  done: "#12a876",
};

export type FilmProps = { hasMusic: boolean; dof?: boolean };
