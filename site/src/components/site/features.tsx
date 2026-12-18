"use client";

import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { Accent } from "./accent";
import type { MediaAvailability } from "@/lib/media";
import { NotchStill, NotchVideo, type Focus, type NotchBox } from "./notch-video";

type Feature = {
  id: string;
  /** The plain lead-in, then the words that carry the accent. */
  title: [string, string];
  body: string;
  video: { src: string; poster: string; label: string; aspect: number; notch?: NotchBox; focus?: Focus };
  /** A screenshot shown until `video` has been recorded. Once both of its files exist, the video takes over. */
  still?: { src: string; alt: string };
  /** A drawn stand-in, for a feature with no screenshot yet. The video replaces it the same way. */
  mock?: "voice";
};

// Recordings are 2x screen captures taken from the top of the screen; the notch is 179 × 32 pt with its left edge at x = 645.5 pt.
const notch = (regionLeft: number, regionWidth: number, regionHeight: number): NotchBox => ({
  left: (645.5 - regionLeft) / regionWidth,
  width: 179 / regionWidth,
  height: 32 / regionHeight,
});
const media = (name: string) => ({ src: `/media/${name}.mp4`, poster: `/media/${name}.jpg` });

const FEATURES: Feature[] = [
  {
    id: "agents",
    title: ["Run agents in parallel, ", "talk to each one."],
    body: "Ask for a team and every helper becomes its own session, with a live status chip in the thread. Open any of them to watch it work or send it a follow-up, even after it has finished.",
    video: {
      ...media("agents"),
      label: "A thread splits a mobile layout check across three agents, then one agent opens as its own session with a follow-up typed in.",
      aspect: 1038 / 1264,
    },
  },
  {
    id: "attention",
    title: ["It taps you ", "on the shoulder."],
    body: "When an agent wants approval or has a question, the notch drops down to say so, then keeps a marker lit until you’ve answered.",
    video: {
      ...media("attention"),
      label: "The notch drops down with “Claude needs input”, then keeps a yellow marker.",
      aspect: 1240 / 300,
      notch: notch(425, 620, 150),
      focus: { x: 0.17, y: 0, w: 0.66, h: 0.56, caption: "Claude needs input" },
    },
  },
  {
    id: "approve",
    title: ["Approve commands ", "without switching apps."],
    body: "See the exact command an agent wants to run and which session is asking. When several are waiting, each gets its own card: approve with ⌘↵ or deny, and that agent picks up the moment you decide.",
    video: {
      ...media("approval"),
      label: "A shell command waits for approval with Deny and Approve buttons.",
      aspect: 1240 / 1200,
      notch: notch(425, 620, 600),
      focus: { x: 0.1, y: 0.19, w: 0.8, h: 0.19, caption: "Approve ⌘↵ or deny" },
    },
  },
  {
    id: "voice",
    title: ["Tell one agent what to do, ", "out loud."],
    body: "Hold ⌃⌥⌘V and say “Tell auth refactor to use pnpm.” Notchbee matches the name to the right session, shows you the words and where they’re going, and sends when you say so. Speech is transcribed on your Mac.",
    mock: "voice",
    video: {
      ...media("voice"),
      label: "Holding the voice shortcut: “Tell auth refactor to use pnpm” is routed to the Auth refactor session and waits for Send.",
      aspect: 1240 / 760,
      notch: notch(425, 620, 380),
    },
  },
  {
    id: "answer",
    title: ["Answer questions ", "without losing focus."],
    body: "Multiple-choice questions arrive as options you can click or pick with a number key. Optional ones can be skipped.",
    video: {
      ...media("question"),
      label: "A question card asks which database to target, with three options.",
      aspect: 1240 / 1360,
      notch: notch(425, 620, 680),
      focus: { x: 0.1, y: 0.3, w: 0.8, h: 0.34, caption: "Pick an option and carry on" },
    },
  },
  {
    id: "glance",
    title: ["Hover to see ", "every session."],
    body: "Point at the notch to see what’s running, what’s waiting and what’s finished. The session that needs you is always first. Once open, the notch stays put until you click outside it, press the chevron or hit Esc.",
    video: {
      ...media("hover"),
      label: "Hovering the notch opens a list of sessions with All sessions and New buttons.",
      aspect: 1200 / 520,
      notch: notch(435, 600, 260),
      focus: { x: 0.52, y: 0.65, w: 0.32, h: 0.18, caption: "All sessions, one hover" },
    },
  },
  {
    id: "find",
    title: ["Find any session ", "in a second."],
    body: "Search by title, project, branch or provider, switch between active and archived, and resolve finished work with one click.",
    video: {
      ...media("sessions"),
      label: "The sessions list with search, Active, Archived and All filters, and four sessions.",
      aspect: 1240 / 1120,
      notch: notch(425, 620, 560),
      focus: { x: 0.1, y: 0.13, w: 0.8, h: 0.11, caption: "Search, filter, resolve" },
    },
  },
  {
    id: "done",
    title: ["It turns green ", "when the work is done."],
    body: "The edge glows green and a card shows what finished and which agent finished it. One click on View takes you to the result.",
    video: {
      ...media("done"),
      label: "A green-edged card says “Frontend build, Claude finished” with a View button.",
      aspect: 1200 / 280,
      notch: notch(435, 600, 140),
      focus: { x: 0.66, y: 0.28, w: 0.22, h: 0.4, caption: "View the result" },
    },
  },
  {
    id: "start",
    title: ["Start a session ", "in seconds."],
    body: "Pick a project, a provider and a model, then type or dictate what you want. The prompt is focused the moment the panel opens, and it grows as you write.",
    video: {
      ...media("new-session"),
      label: "The New tab opens with the prompt focused and example prompts cycling through it.",
      aspect: 1240 / 660,
      notch: notch(425, 620, 330),
      focus: { x: 0.05, y: 0.6, w: 0.62, h: 0.26, caption: "Focused, with ideas to start from" },
    },
  },
  {
    id: "attach",
    title: ["Attach files ", "and screenshots."],
    body: "Drag files onto the notch, paste an image or files copied in Finder with ⌘V, or click the paperclip. It works for new sessions and replies, and what you sent shows up in the thread.",
    still: { src: "/media/attachments-still.jpg", alt: "A thread showing two sent attachments, with a paperclip button next to the reply box." },
    video: {
      ...media("attachments"),
      label: "A thread with two attached files, build-chart.png and release-notes.md, and a reply box with a paperclip button.",
      aspect: 1240 / 1360,
      notch: notch(425, 620, 680),
    },
  },
  {
    id: "mac",
    title: ["Let agents act on your Mac, ", "with your say-so."],
    body: "Agents can ask to open apps and links, draft an email in Gmail or Mail, use the clipboard, reveal files in Finder, control music or run the Shortcuts you allow. The card shows exactly what will run, and nothing happens until you approve it. Every time.",
    video: {
      ...media("mac-actions"),
      label: "A Mac action card asks to open a Gmail compose link to draft a summary email, with Deny and Approve buttons.",
      aspect: 1038 / 1264,
    },
  },
  {
    id: "notify",
    title: ["Get a banner ", "when you’re not looking."],
    body: "If an agent needs approval, asks a question, finishes or fails while the notch alert isn’t visible, macOS shows a notification. Approve from the banner after you authenticate. Each kind has its own switch in Settings, and Send Test shows you what to expect.",
    still: { src: "/media/notification-still.jpg", alt: "Settings → Notifications: a switch for approval needed, question asked, session finished and session failed, and a Send Test button." },
    video: {
      ...media("notification"),
      label: "A macOS notification asks to approve a command; Settings → Notifications has a switch for each event and a Send Test button.",
      aspect: 1840 / 1304,
    },
  },
  {
    id: "read",
    title: ["Read the whole reply, ", "properly formatted."],
    body: "Markdown, tables, highlighted code, plans and tool calls all render in the notch. Copy any message, or reply right below it.",
    video: {
      ...media("thread"),
      label: "A thread shows a formatted table, a checklist and a reply box.",
      aspect: 1240 / 1360,
      notch: notch(425, 620, 680),
      focus: { x: 0.1, y: 0.24, w: 0.8, h: 0.26, caption: "Tables, code and plans" },
    },
  },
  {
    id: "ship",
    title: ["Commit, push and ", "open the pull request."],
    body: "Switch branches, review what changed, write a commit message or have one written, push, then check or merge the pull request.",
    video: {
      ...media("workspace"),
      label: "The workspace menu shows the branch, an open pull request and Commit, Push and Pull buttons.",
      aspect: 1240 / 1360,
      notch: notch(425, 620, 680),
      focus: { x: 0.08, y: 0.42, w: 0.84, h: 0.24, caption: "Commit · push · merge" },
    },
  },
  {
    id: "glow",
    title: ["It glows while ", "your agents work."],
    body: "A comet of light runs along the edge of the notch for as long as a session is running. No spinner, no extra window. Just a glance at the top of your screen.",
    video: {
      ...media("glow"),
      label: "Light sweeps along the edge of the notch while a session runs.",
      aspect: 1200 / 260,
      notch: notch(435, 600, 130),
      focus: { x: 0.27, y: 0, w: 0.46, h: 0.55, caption: "Running, at a glance" },
    },
  },
  {
    id: "usage",
    title: ["See your limits ", "at a glance."],
    body: "Each provider gets a pill in the notch showing the percentage left on its tightest limit. Hover for the Session and Weekly bars and when they reset, or click to open Usage in Settings.",
    still: { src: "/media/usage-still.jpg", alt: "Usage pills for Claude and Codex in the notch, and the hover card with Session and Weekly bars and reset times." },
    video: {
      ...media("usage"),
      label: "Pills for Claude at 73% and Codex at 48% in the notch; hovering shows Session and Weekly bars with reset times.",
      aspect: 1240 / 760,
      notch: notch(425, 620, 380),
    },
  },
];

export function Features({ available }: { available: MediaAvailability }) {
  const reduce = useReducedMotion();
  const rise = (delay = 0) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 32 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 0.25 },
          transition: { duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <section id="how" className="px-5 pt-20 pb-28 sm:pt-28">
      <motion.div {...rise()} className="mx-auto max-w-3xl text-center">
        <h2 className="font-heading text-[clamp(2.2rem,5vw,3.9rem)] leading-[0.98] font-semibold tracking-[-0.045em] text-ink">
          Stop being <Accent>your agents’ bottleneck.</Accent>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed tracking-[-0.01em] text-slate">
          Every agent stalls on an approval or a question sooner or later. Notchbee shows you which one, what it
          needs and lets you answer from the notch, without leaving the app you’re working in.
        </p>
      </motion.div>

      <div className="mx-auto mt-24 flex max-w-6xl flex-col gap-28 sm:mt-32 sm:gap-40">
        {FEATURES.map((feature, index) => {
          const tall = feature.video.aspect < 1.4;
          const recorded = available[feature.video.src.split("/").pop()!] && available[feature.video.poster.split("/").pop()!];
          const flipped = index % 2 === 1;
          return (
            <article
              key={feature.id}
              id={feature.id}
              className={cn(
                "grid items-center gap-10 lg:gap-20",
                flipped ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]",
              )}
            >
              <motion.div {...rise()} className={cn("max-w-md", flipped && "lg:order-2 lg:justify-self-end")}>
                <h3 className="font-heading text-[clamp(1.9rem,3.6vw,2.9rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-ink">
                  {feature.title[0]}
                  <Accent>{feature.title[1]}</Accent>
                </h3>
                <p className="mt-5 text-[16.5px] leading-relaxed tracking-[-0.01em] text-slate">{feature.body}</p>
              </motion.div>
              <motion.div
                {...rise(0.1)}
                className={cn("w-full", flipped && "lg:order-1", tall && "mx-auto max-w-[460px]")}
              >
                {feature.mock === "voice" && !recorded ? (
                  <VoiceMock />
                ) : feature.still && !recorded ? (
                  <NotchStill src={feature.still.src} alt={feature.still.alt} aspect={feature.video.aspect} />
                ) : (
                  <NotchVideo {...feature.video} />
                )}
              </motion.div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** The voice command card, drawn to match the app's own, until a recording of it exists. */
function VoiceMock() {
  return (
    <figure
      aria-label="Voice command: “Tell auth refactor to use pnpm” is routed to the Auth refactor session and waits for Send."
      className="relative rounded-[22px] bg-[#0d0e12] p-[5px] shadow-[0_1px_0_0_rgba(255,255,255,0.08)_inset,0_40px_80px_-40px_rgba(10,12,20,0.55),0_12px_30px_-18px_rgba(10,12,20,0.4)]"
    >
      <div aria-hidden className="relative overflow-hidden rounded-[17px] bg-black px-6 pt-14 pb-8 sm:px-10">
        <div className="absolute top-0 left-1/2 h-8 w-44 -translate-x-1/2 rounded-b-[14px] bg-notch ring-1 ring-comet-a/50 shadow-[0_6px_24px_-6px_var(--comet-a)]" />
        <div className="flex items-center justify-center gap-1.5 text-[12px] text-white/55">
          <span>Hold</span>
          {["⌃", "⌥", "⌘", "V"].map((key) => (
            <kbd key={key} className="min-w-6 rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-center font-sans text-white/85">
              {key}
            </kbd>
          ))}
        </div>
        <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <p className="text-[15px] leading-snug tracking-[-0.01em] text-white">
            <span className="text-white/45">Tell auth refactor </span>to use pnpm instead of npm.
          </p>
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-white/60">
              <span className="text-comet-a">↪</span>
              <span className="truncate">Auth refactor</span>
            </span>
            <span className="flex shrink-0 gap-2 text-[12.5px]">
              <span className="rounded-md border border-white/15 px-2.5 py-1 text-white/75">Edit</span>
              <span className="rounded-md bg-comet-a px-2.5 py-1 font-medium text-white">Send</span>
            </span>
          </div>
        </div>
        <p className="mt-4 text-center text-[12px] text-white/40">Transcribed on your Mac</p>
      </div>
    </figure>
  );
}
