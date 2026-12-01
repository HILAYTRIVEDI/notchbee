import { existsSync } from "node:fs";
import path from "node:path";

/** Whether `public/media/<file>` exists. Checked while the page is built, so media can be dropped in later. */
export function hasMedia(file: string) {
  return existsSync(path.join(process.cwd(), "public", "media", file));
}

/** Media that may not have been recorded yet, by name. Resolved on the server and passed down to the page. */
export type MediaAvailability = Record<string, boolean>;

export function mediaAvailability(files: string[]): MediaAvailability {
  return Object.fromEntries(files.map((file) => [file, hasMedia(file)]));
}
