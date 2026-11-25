import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { ClosingDecor, LandingPractice, SolutionSteps, WorkedExample } from "@/components/landing/WorkedExample";
import styles from "@/components/landing/landing.module.css";
import { canPreviewLandingWithoutClerk } from "@/lib/landing-preview";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "dSolve — photograph a question, get the working",
  description:
    "Photograph or type a maths, physics or chemistry question. Follow the working, ask about a step and practise the same idea. Class 6 to JEE and NEET.",
};

const questions = [
  {
    question: "What can I solve?",
    answer: "dSolve works through maths, physics and chemistry questions from Class 6 through JEE and NEET. Photograph a single question or a worksheet, and add instructions if you want help with a specific part.",
  },
  {
    question: "Can I type a question or fix a misread photo?",
    answer: "Yes. Type with the maths editor and live preview, or correct the text dSolve read from your photo and solve again.",
  },
  {
    question: "How are answers checked?",
    answer: "For multiple-choice and numerical questions with a single answer, a second model works out the answer independently.",
  },
  {
    question: "Can I reopen past solutions?",
    answer: "Yes. Your account keeps your solutions, follow-up questions and practice so you can revisit them later.",
  },
  {
    question: "How do credits work?",
    answer: "Your account shows the credit cost of each action. If a solve fails or the photo contains no question, the credit is returned.",
  },
];

export default async function LandingPage() {
  const signedIn = !canPreviewLandingWithoutClerk() && Boolean((await auth()).userId);
  const destination = signedIn ? "/solve" : "/sign-in";

  return (
    <div className={`${styles.page} ${inter.className}`}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}><span>d</span>Solve</Link>
        <Link href={destination} className={styles.signIn}>{signedIn ? "Open dSolve" : "Sign in"}</Link>
      </header>

      <main className={styles.main}>
        <WorkedExample
          heading="Snap it. See how it’s solved."
          description="Photograph a maths, physics or chemistry question and follow the working, step by step."
        />

        <section className={`${styles.section} ${styles.stepHelp}`} aria-labelledby="step-help-title">
          <div className={styles.helpMedia} aria-hidden="true">
            <Image src="/landing/notebook.webp" alt="" fill sizes="(max-width: 720px) 100vw, 44vw" />
            <div className={styles.helpSample}><SolutionSteps highlight /></div>
          </div>
          <div className={styles.helpCopy}>
            <h2 id="step-help-title">Ask about the line that lost you.</h2>
            <details className={styles.helpDetails}>
              <summary>Why set each factor to zero?</summary>
              <p>A product is zero when at least one factor is zero. Set each factor to zero to find the two values of <i>x</i>.</p>
            </details>
          </div>
        </section>

        <section className={`${styles.section} ${styles.practice}`} aria-labelledby="practice-title">
          <h2 id="practice-title">Try the next one yourself.</h2>
          <LandingPractice />
          <p className={styles.tryFirst}><strong>Want to try first?</strong> Send your working for feedback before seeing the answer.</p>
        </section>

        <section id="faq" className={`${styles.section} ${styles.faq}`} aria-labelledby="faq-title">
          <h2 id="faq-title">Good to know</h2>
          {questions.map(({ question, answer }) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>

        <section className={styles.closing} aria-labelledby="closing-title">
          <ClosingDecor>
            <h2 id="closing-title">Bring the question you’re stuck on.</h2>
            <Link href={destination} className={styles.primary}>{signedIn ? "Open dSolve" : "Sign in to solve"}</Link>
          </ClosingDecor>
        </section>
      </main>

      <footer className={styles.footer}>
        <Link href="/" className={styles.brand}><span>d</span>Solve</Link>
        <nav aria-label="Footer">
          <a href="#sample">How it works</a>
          <a href="#faq">FAQ</a>
        </nav>
      </footer>
    </div>
  );
}
