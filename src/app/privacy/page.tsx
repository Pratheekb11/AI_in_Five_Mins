import type { Metadata } from "next";
import Link from "next/link";
import { ResetProgress } from "@/components/ResetProgress";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { KEPT_KEYS } from "@/lib/storageKeys";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "What this site keeps",
  description:
    "Everything AIinFive stores, where it stores it, what the analytics count, and how to wipe your progress in one tap. No accounts, no advertising, and nothing you type leaves your browser.",
  path: "/privacy",
});

/**
 * The privacy page.
 */

/** Matches `REPLAY` in `src/lib/posthog.ts`: the recording paragraph is only
 *  true when the recorder is opted in. */
const REPLAY = process.env.NEXT_PUBLIC_POSTHOG_REPLAY === "1";

const STORED = [
  {
    key: "llai-progress",
    what: "Which modules you have finished and what each check scored.",
  },
  { key: "llai-best", what: "Your best score in each game." },
  {
    key: "llai-own-tasks",
    what: "The tasks you typed into the task audit, if you typed any.",
  },
  {
    key: "llai-name",
    what: "The name you asked to have printed on a certificate, if you asked.",
  },
  {
    key: "llai-celebrated",
    what: "Which finishes have already been celebrated, so it happens once.",
  },
  {
    key: "llai-local-telemetry",
    what: "A local copy of whether you interacted with each lesson's game, only for the /admin diagnostic page on this browser. Never sent anywhere.",
  },
  {
    key: "llai-tap-hint-count",
    what: "How many times the tap-a-choice animation has been shown on each game, so it appears on your first few visits to that game and then stops.",
  },
  { key: "llai-theme", what: "Light or dark." },
  { key: "llai-muted", what: "Whether the game sounds are off." },
];

export default function Privacy() {
  return (
    <>
      <SiteHeader />

      <main id="content" className="mx-auto max-w-3xl px-5 py-12 md:py-16">
        <p className="label text-ink-faint mb-4">Privacy</p>
        <h1 className="display-xl mb-5">What this site keeps.</h1>
        <p className="prose-measure text-ink-soft mb-10 text-xl">
          There is no account to make, no server holding your work and nothing
          here that could identify you. This page is the whole of it.
        </p>

        <section className="mb-10">
          <h2 className="display-md mb-3">Everything is in your browser</h2>
          <div className="prose-measure text-ink-soft space-y-3">
            <p>
              Your progress, your scores and your name on a certificate are
              written to this browser&rsquo;s local storage and never leave it.
              Nobody else can read them, including me. Open the site in a
              different browser and it will not know you.
            </p>
            <p>
              That also means it is not a backup. Clearing your browser data
              clears this too.
            </p>
          </div>

          <ul className="mt-5 space-y-2">
            {STORED.map((item) => (
              <li key={item.key} className="plate flex flex-col gap-1 p-3">
                <span className="data text-sm font-bold">{item.key}</span>
                <span className="text-ink-soft text-sm">{item.what}</span>
              </li>
            ))}
          </ul>

          <p className="prose-measure text-ink-soft mt-5">
            The Reset button in the masthead wipes everything above except two
            things it deliberately keeps:{" "}
            {KEPT_KEYS.map((key) => (
              <span key={key} className="data text-sm">
                {key}{" "}
              </span>
            ))}
            stay, because being flipped back to light mode with the sound on
            is a worse surprise than keeping them.
          </p>

          <div className="mt-4 flex items-center gap-2">
            <span className="label text-ink-faint">Or from right here:</span>
            <ResetProgress />
          </div>
        </section>

        <section className="mb-10">
          <h2 className="display-md mb-3">What is counted</h2>
          <div className="prose-measure text-ink-soft space-y-3">
            <p>
              Page views and visitor counts come from Vercel Web Analytics,
              which sets no cookies and builds no profile across sites. On top
              of that the site sends events: how long a page was open, when a
              game was started and finished, what a check scored, how long
              until the first tap on a page&rsquo;s game, which screen of a
              chapter you reached, and whether you took the closing
              screen&rsquo;s action into the next lesson.
            </p>
            <p>
              Those same events also go to PostHog, which is where I read
              them. It records the page, the screen you got to, what you
              clicked and the fact that one visit is one visit, so that
              &ldquo;half of people stop on the third screen of chapter
              two&rdquo; is a thing I can find out and fix. To count a visit
              once it stores an identifier of its own in this browser, under a
              key beginning{" "}
              <span className="data text-sm">ph_</span>, and a cookie of the
              same name. It is a random string this site made up, attached to
              no account and to no name, and it is never sent to anyone else.
            </p>
            {REPLAY && (
              <p>
                PostHog also keeps a recording of the visit: where the pointer
                went, what was tapped, how the page changed. It is a copy of
                the page itself, not a video of your screen, and it is how I see
                the moment a game confused somebody rather than guessing at it.
                PostHog can also have a model watch these recordings and note
                where people got stuck. Every box you type into is recorded as
                asterisks, and so is every place the site prints back what you
                typed: the token tiles, your own task list, the name on a
                certificate. The certificate itself and the mascot are not
                recorded at all.
              </p>
            )}
            <p>
              Every value in the events is either the lesson slug, which is
              already in the address bar, or a number the site itself
              produced. Nothing you type is sent anywhere, nothing you have
              saved on this site is sent anywhere, and the only thing joining
              any of it up is that random per-browser string. The{" "}
              <span className="data text-sm">/admin</span>{" "}page reads a local
              copy of the interaction ones back out of this browser&rsquo;s own
              storage. It is a way to check the instrumentation works, not a
              view of anyone else&rsquo;s visit.
            </p>
            <p>
              If your browser or an extension blocks it, nothing on the site
              stops working. That is on purpose.
            </p>
          </div>
        </section>

        <section className="mb-10">
          <h2 className="display-md mb-3">What is loaded from elsewhere</h2>
          <div className="prose-measure text-ink-soft space-y-3">
            <p>
              Each lesson can embed one YouTube video. Those are loaded from{" "}
              <span className="data text-sm">youtube-nocookie.com</span>{" "}and
              only after you press play. Until then the page holds a still
              image and no request has been made on your behalf. Once you
              press play, YouTube&rsquo;s own terms apply to that player.
            </p>
            <p>
              The analytics above are the only other thing loaded from
              elsewhere: Vercel&rsquo;s own, served from this site&rsquo;s
              address, and PostHog&rsquo;s library, fetched from{" "}
              <span className="data text-sm">posthog.com</span> after the page
              has finished loading so it cannot slow anything down. Beyond
              those there is no advertising, no advertising network, no fonts
              loaded at request time and nothing that follows you to another
              site.
            </p>
          </div>
        </section>

        <section className="mb-10">
          <h2 className="display-md mb-3">Where the material comes from</h2>
          <p className="prose-measure text-ink-soft">
            The datasets, encyclopedia paragraphs and word vectors the games run
            on carry their own licences, and each one is named with its source
            and revision at the foot of the page that uses it.
          </p>
        </section>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/"
            className="plate misreg btn-primary font-display inline-block px-4 py-2.5 font-bold"
          >
            Back to the start
          </Link>
          <a
            href="mailto:bpratheek122@gmail.com"
            className="plate misreg font-display inline-block px-4 py-2.5 font-bold"
          >
            Ask me about any of this
          </a>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
