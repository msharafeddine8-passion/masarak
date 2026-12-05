"use client";

// Guest mode for /quiz/today: a visitor who is not signed in can play today's
// set right away. Nothing is saved (no session row, no XP, no streak); at the
// end we invite them to sign up and come back via ?next=/quiz/today.
//
// "Today's set" is the same for every guest on a given day: questions are
// picked with a date-seeded shuffle, one per subject first so the set is varied.
// quiz_questions is publicly readable, so this needs no API route. To stay
// light on slow phones we first load only ids + subjects, then the 10 chosen.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";

const SET_SIZE = 10;
const NEXT = "/quiz/today";

type Q = {
  id: number;
  subject: string;
  stem: string;
  options: string[];
  correct_index: number;
  explanation: string | null;
};

const L = {
  ar: {
    badge: "وضع الضيف",
    title: "اختبار اليوم",
    intro: "جرّب أسئلة اليوم بلا حساب. نتيجتك ما بتنحفظ، ولا بتجمع XP أو سلسلة أيام.",
    start: "ابدأ كضيف",
    login: "عندي حساب — سجّل دخول",
    loading: "عم نحضّر أسئلة اليوم…",
    empty: "ما في أسئلة متاحة هلّق. جرّب بعد شوي.",
    question: (i: number, n: number) => `السؤال ${i} من ${n}`,
    check: "تحقّق",
    next: "السؤال التالي",
    finish: "شوف النتيجة",
    correct: "✅ صح!",
    wrong: "❌ مش صح. الجواب الصحيح:",
    doneTitle: "خلّصت اختبار اليوم!",
    score: (s: number, n: number) => `نتيجتك: ${s} من ${n}`,
    notSaved: "كضيف، هالنتيجة ما انحفظت.",
    signupTitle: "بدّك تحفظ تقدّمك؟",
    signupBody: "بحساب مجاني منحفظلك النتائج، بتجمع XP، بتحافظ على سلسلة الأيام، وبتصير الأسئلة تتكيّف مع مستواك.",
    signup: "أنشئ حساب مجاني",
    haveAccount: "عندي حساب",
  },
  en: {
    badge: "Guest mode",
    title: "Today's quiz",
    intro: "Try today's questions without an account. Your result isn't saved, and you don't earn XP or a streak.",
    start: "Play as a guest",
    login: "I have an account — log in",
    loading: "Preparing today's questions…",
    empty: "No questions are available right now. Try again shortly.",
    question: (i: number, n: number) => `Question ${i} of ${n}`,
    check: "Check",
    next: "Next question",
    finish: "See my result",
    correct: "✅ Correct!",
    wrong: "❌ Not quite. The right answer:",
    doneTitle: "You finished today's quiz!",
    score: (s: number, n: number) => `Your score: ${s} of ${n}`,
    notSaved: "As a guest, this result was not saved.",
    signupTitle: "Want to keep your progress?",
    signupBody: "With a free account we save your results, you earn XP, keep your daily streak, and questions adapt to your level.",
    signup: "Create a free account",
    haveAccount: "I have an account",
  },
};

/** Small deterministic PRNG (mulberry32) seeded from a string. */
function seeded(seedText: string) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickToday(rows: { id: number; subject: string }[], seedText: string): number[] {
  const rand = seeded(seedText);
  const shuffled = [...rows].sort((a, b) => a.id - b.id);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  // One per subject first (variety), then fill.
  const picked: number[] = [];
  const seen = new Set<string>();
  for (const r of shuffled) {
    if (picked.length >= SET_SIZE) break;
    if (!seen.has(r.subject)) { seen.add(r.subject); picked.push(r.id); }
  }
  for (const r of shuffled) {
    if (picked.length >= SET_SIZE) break;
    if (!picked.includes(r.id)) picked.push(r.id);
  }
  return picked;
}

export default function GuestQuiz() {
  const { dir, locale } = useI18n();
  const lang = locale === "en" ? "en" : "ar";
  const l = L[lang];

  const [started, setStarted] = useState(false);
  const [questions, setQuestions] = useState<Q[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (!started || questions) return;
    (async () => {
      try {
        const base = () =>
          supabase.from("quiz_questions").select("id, subject").eq("status", "active").eq("question_type", "mcq");
        let { data: ids } = await base().eq("language", lang);
        // English pool is small; fall back to Arabic if it can't fill a set.
        if (!ids || ids.length < SET_SIZE) ({ data: ids } = await base().eq("language", "ar"));
        if (!ids || ids.length === 0) { setFailed(true); return; }
        const chosen = pickToday(ids as { id: number; subject: string }[], `${today}:${lang}`);
        const { data: full } = await supabase
          .from("quiz_questions")
          .select("id, subject, stem, options, correct_index, explanation")
          .in("id", chosen);
        const byId = new Map(((full as Q[] | null) ?? []).map((q) => [q.id, q]));
        const ordered = chosen
          .map((id) => byId.get(id))
          .filter((q): q is Q => !!q && Array.isArray(q.options) && q.options.length > 1);
        if (ordered.length === 0) { setFailed(true); return; }
        setQuestions(ordered);
      } catch {
        setFailed(true);
      }
    })();
  }, [started, questions, lang, today]);

  const q = questions?.[index];
  const isLast = questions ? index === questions.length - 1 : false;

  function check() {
    if (selected === null || !q) return;
    setChecked(true);
    if (selected === q.correct_index) setScore((s) => s + 1);
  }

  function advance() {
    if (isLast) { setDone(true); return; }
    setIndex((i) => i + 1);
    setSelected(null);
    setChecked(false);
  }

  const loginHref = `/auth/login?next=${encodeURIComponent(NEXT)}`;
  const registerHref = `/auth/register?next=${encodeURIComponent(NEXT)}`;

  return (
    <main className="min-h-screen bg-bg py-8 px-4" dir={dir}>
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-6">
          <span className="inline-block text-xs font-bold bg-amber-100 text-amber-800 px-3 py-1 rounded-full mb-3">{l.badge}</span>
          <h1 className="text-3xl font-extrabold text-primary">🎯 {l.title}</h1>
        </div>

        {!started && (
          <div className="card shadow-card text-center">
            <p className="text-ink-muted mb-5">{l.intro}</p>
            <button onClick={() => setStarted(true)} className="btn-primary w-full py-3.5 text-lg">
              {l.start}
            </button>
            <Link href={loginHref} className="inline-block mt-4 text-sm font-semibold text-primary hover:underline">
              {l.login}
            </Link>
          </div>
        )}

        {started && !questions && !failed && (
          <div className="card text-center text-ink-subtle">{l.loading}</div>
        )}

        {failed && <div className="card text-center text-ink-muted">{l.empty}</div>}

        {q && !done && (
          <div className="card shadow-card">
            <div className="text-xs text-ink-subtle mb-2">{l.question(index + 1, questions!.length)}</div>
            <div className="h-1.5 bg-bg-soft rounded-full overflow-hidden mb-4">
              <div className="h-full bg-primary" style={{ width: `${Math.round((100 * (index + (checked ? 1 : 0))) / questions!.length)}%` }} />
            </div>
            <h2 className="text-lg font-bold text-ink mb-4 leading-relaxed">{q.stem}</h2>
            <div className="space-y-2" role="radiogroup">
              {q.options.map((opt, i) => {
                const isCorrect = checked && i === q.correct_index;
                const isWrongPick = checked && i === selected && i !== q.correct_index;
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={selected === i}
                    disabled={checked}
                    onClick={() => setSelected(i)}
                    className={`w-full text-start border-2 rounded-xl px-4 py-3 font-semibold transition-colors ${
                      isCorrect
                        ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                        : isWrongPick
                        ? "border-red-400 bg-red-50 text-red-700"
                        : selected === i
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-line text-ink hover:border-primary"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {checked && (
              <div className="mt-4 rounded-xl bg-bg-soft p-3 text-sm" aria-live="polite">
                <div className="font-bold mb-1">
                  {selected === q.correct_index ? l.correct : `${l.wrong} ${q.options[q.correct_index]}`}
                </div>
                {q.explanation && <p className="text-ink-muted">{q.explanation}</p>}
              </div>
            )}

            <button
              onClick={checked ? advance : check}
              disabled={selected === null}
              className="btn-primary w-full py-3 mt-5 disabled:opacity-50"
            >
              {!checked ? l.check : isLast ? l.finish : l.next}
            </button>
          </div>
        )}

        {done && questions && (
          <div className="space-y-4">
            <div className="card shadow-card text-center">
              <div className="text-5xl mb-2">🏁</div>
              <h2 className="text-2xl font-extrabold text-primary mb-1">{l.doneTitle}</h2>
              <p className="text-lg font-bold text-ink">{l.score(score, questions.length)}</p>
              <p className="text-xs text-ink-subtle mt-1">{l.notSaved}</p>
            </div>
            <div className="bg-gradient-hero text-white rounded-3xl p-6 text-center">
              <h3 className="text-xl font-extrabold mb-2">{l.signupTitle}</h3>
              <p className="text-white/90 text-sm mb-4">{l.signupBody}</p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                <Link href={registerHref} className="bg-surface text-primary font-extrabold px-6 py-3 rounded-xl">
                  {l.signup}
                </Link>
                <Link href={loginHref} className="border-2 border-white/70 text-white font-bold px-6 py-3 rounded-xl">
                  {l.haveAccount}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
