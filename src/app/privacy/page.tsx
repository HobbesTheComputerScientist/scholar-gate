import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/src/components/logo";
import { YourData } from "@/src/components/your-data";

export const metadata: Metadata = { title: "Privacy and AI | Research Coach" };

const SECTIONS = [
  {
    title: "What we save",
    body: "Your email and when you confirmed your age, if you make an account, and what you write in your projects: topics, answers, saved papers, and chats with the coach. We use it to run the app. There are no ads.",
  },
  {
    title: "Who else sees it",
    body: "To write lessons, quizzes, and replies, your project text is sent to an AI company (Groq, and Google Gemini if it is turned on). Search words go to OpenAlex, Wikipedia, and YouTube to find papers, articles, and videos. Accounts and projects are stored with Supabase.",
  },
  {
    title: "What not to type",
    body: "Leave out full names, addresses, phone numbers, health details, and anything private about you or someone else. Your research doesn't need them.",
  },
  {
    title: "On a shared computer",
    body: "Unfinished answers are kept in this browser so a refresh doesn't lose them. Signing out clears them, so sign out when you're done on a school or library computer.",
  },
  {
    title: "The AI can be wrong",
    body: "Lessons, grades, and feedback are written by AI and can contain mistakes. Check anything important in the paper itself or with a teacher.",
  },
  {
    title: "How long we keep it",
    body: "Until you delete it. Deleting a project from your home page removes it, its chat, and its papers. The companies above may keep their own short-term logs.",
  },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-10 px-4 py-6 sm:px-6">
      <header>
        <Link href="/" aria-label="Research Coach home">
          <Logo />
        </Link>
      </header>
      <main className="space-y-8 pb-20">
        <h1 className="text-3xl font-semibold tracking-tight">Privacy and AI</h1>
        {SECTIONS.map((section) => (
          <section key={section.title} className="space-y-1.5">
            <h2 className="font-semibold">{section.title}</h2>
            <p className="text-pretty leading-relaxed text-slate-300">{section.body}</p>
          </section>
        ))}
        <section className="space-y-3">
          <div className="space-y-1.5">
            <h2 className="font-semibold">Your data, your choice</h2>
            <p className="text-pretty leading-relaxed text-slate-300">
              Get a copy of everything you&apos;ve written here, or delete all of it at once.
            </p>
          </div>
          <YourData />
        </section>
        <p className="text-sm text-slate-400">
          Research Coach is in beta. It&apos;s for people 13 and older. If you&apos;re under
          18, you need a parent&apos;s or guardian&apos;s permission to make an account.
        </p>
      </main>
    </div>
  );
}
