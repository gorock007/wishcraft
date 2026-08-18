import Link from "next/link";
import {
  BookOpenText,
  ChartLineUp,
  ChatCircleText,
  Fire,
  Headphones,
  House,
  Lightning,
  ListChecks,
  Microphone,
  Play,
  Sparkle,
  Trophy,
  UserCircle,
  Waveform,
} from "@phosphor-icons/react/dist/ssr";
import { issueNaatiAceHostToken, NAATIACE_BOUNDARY } from "@/lib/auth/host";
import { repository } from "@/lib/store";
import { NaatiAceWishClient } from "@/components/demo/naatiace-wish-client";

const waveHeights = [
  24, 43, 67, 35, 78, 52, 89, 40, 68, 32, 74, 49, 85, 38, 61, 28,
];

export const metadata = { title: "NaatiAce Pilot" };
export const dynamic = "force-dynamic";

export default async function NaatiAceDemoPage() {
  const token = await issueNaatiAceHostToken({
    userId: "learner_ava",
    workspaceId: "workspace_sydney",
    traits: {
      plan: "paid",
      language: "English",
      cohort: "invite-pilot",
      country: "AU",
    },
  });
  const theme = await repository.evaluateFeature("fb_feat_theme", {
    ...NAATIACE_BOUNDARY,
    userId: "learner_ava",
    workspaceId: "workspace_sydney",
    cohorts: ["invite-pilot"],
  });
  return (
    <main className="naati-page" data-night={theme.enabled}>
      <header className="naati-nav">
        <div className="naati-logo">
          <span className="naati-logo__mark">
            <Waveform size={18} weight="bold" />
          </span>{" "}
          NaatiAce
        </div>
        <nav className="naati-nav__links">
          <span>Practice</span>
          <span>Mock exams</span>
          <span>Vocabulary</span>
          <span>Results</span>
        </nav>
        <div className="naati-nav__account">
          <span className="naati-plan">Pro plan</span>
          <span className="naati-avatar">AV</span>
        </div>
      </header>
      <div className="naati-layout">
        <aside className="naati-sidebar">
          <div className="naati-sidebar__label">Learn</div>
          <div className="naati-side-link" data-active>
            <House size={15} weight="fill" /> Dashboard
          </div>
          <div className="naati-side-link">
            <Headphones size={15} /> Study mode
          </div>
          <div className="naati-side-link">
            <ListChecks size={15} /> Mock exam
          </div>
          <div className="naati-side-link">
            <BookOpenText size={15} /> Vocabulary
          </div>
          <div className="naati-sidebar__label">Progress</div>
          <div className="naati-side-link">
            <ChartLineUp size={15} /> Results
          </div>
          <div className="naati-side-link">
            <Trophy size={15} /> Achievements
          </div>
          <div className="naati-side-link">
            <UserCircle size={15} /> Account
          </div>
        </aside>
        <section className="naati-main">
          <div className="naati-welcome">
            <div>
              <h1>Good evening, Ava</h1>
              <p>
                Continue your English CCL preparation. You’re building a strong
                rhythm.
              </p>
            </div>
            <div className="naati-streak">
              <Fire size={17} weight="fill" color="#eb7245" />
              <span>
                <strong>12</strong> day streak
              </span>
            </div>
          </div>
          <section className="naati-hero">
            <div className="naati-hero__copy">
              <span>Recommended next</span>
              <h2>Healthcare dialogue: hospital discharge</h2>
              <p>
                Practice consecutive interpreting with a 3-minute English–Hindi
                study dialogue.
              </p>
              <button className="naati-start" type="button">
                <Play size={13} weight="fill" /> Continue practice
              </button>
            </div>
            <div className="naati-hero__visual">
              <div className="sound-wave">
                {waveHeights.map((height, index) => (
                  <span
                    key={`${height}-${index}`}
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
            </div>
          </section>
          <div className="naati-grid">
            <article className="naati-card">
              <div className="naati-card__icon">
                <Microphone size={17} />
              </div>
              <h3>Speaking practice</h3>
              <p>Build accuracy and delivery across 18 dialogue sets.</p>
              <div className="naati-card__meta">
                <span>7 of 18 complete</span>
                <span>Continue →</span>
              </div>
            </article>
            <article className="naati-card">
              <div className="naati-card__icon">
                <ChatCircleText size={17} />
              </div>
              <h3>Vocabulary review</h3>
              <p>Review terminology from your recent weak topics.</p>
              <div className="naati-card__meta">
                <span>42 words due</span>
                <span>Review →</span>
              </div>
            </article>
            <article className="naati-card">
              <div className="naati-card__icon">
                <Lightning size={17} />
              </div>
              <h3>Readiness score</h3>
              <p>Your recent practice suggests steady exam readiness.</p>
              <div className="naati-card__meta">
                <span>Updated today</span>
                <span>78%</span>
              </div>
            </article>
          </div>
          <div className="naati-pilot-banner">
            <Sparkle size={14} weight="fill" color="#ef6049" />
            <span>
              <strong>Invite-only Wish pilot.</strong> Ask for a personal
              improvement or report a problem—the standard exam rules stay
              protected.
            </span>
            <Link href="/dashboard">Open team control plane</Link>
          </div>
        </section>
      </div>
      <NaatiAceWishClient token={token} />
    </main>
  );
}
