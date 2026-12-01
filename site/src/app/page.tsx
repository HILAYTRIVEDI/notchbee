import { Closing, Footer } from "@/components/site/closing";
import { Features } from "@/components/site/features";
import { Hero } from "@/components/site/hero";
import { NotchNav } from "@/components/site/notch-nav";
import { TryIt } from "@/components/site/try-it";
import { WhatsNew } from "@/components/site/whats-new";
import { hasMedia, mediaAvailability } from "@/lib/media";

// Recordings that another job is still making. Each one swaps in by itself once both of its files exist.
const PENDING = ["attachments", "notification", "usage"].flatMap((name) => [`${name}.mp4`, `${name}.jpg`]);

export default function Home() {
  // The 3D film replaces the 21 s launch video as soon as film.mp4 and film.jpg are in public/media.
  const film = hasMedia("film.mp4") && hasMedia("film.jpg")
    ? {
        src: "/media/film.mp4",
        poster: "/media/film.jpg",
        duration: "0:30",
        label:
          "Notchbee film: a MacBook, with the camera moving around the notch as it glows, asks for approval and finishes, then shows attachments, usage and a notification.",
      }
    : {
        src: "/media/launch.mp4",
        poster: "/media/launch.jpg",
        duration: "0:21",
        label: "Notchbee launch video: starting a session, approving a command, the done card and committing from the notch.",
      };

  return (
    <>
      <NotchNav />
      <main className="flex-1">
        <Hero film={film} />
        <WhatsNew />
        <TryIt />
        <Features available={mediaAvailability(PENDING)} />
        <Closing />
      </main>
      <Footer />
    </>
  );
}
