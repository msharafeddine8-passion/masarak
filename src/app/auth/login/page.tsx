"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";
import { useI18n } from "@/lib/i18n";
import { fetchMyOrgs } from "@/lib/org";
import { isOpenItem } from "@/lib/deadline";

/**
 * Post-login destination from `?next=` (or the legacy `?redirect=`). Only a
 * same-origin relative path is accepted — "/quiz/today" yes; "//evil.com",
 * "/\evil.com", "https://…" or anything with whitespace/backslashes no — so
 * the login page can never be used as an open redirect.
 */
function safeNextFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("next") ?? params.get("redirect");
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    // Never bounce back into the auth pages themselves.
    if (url.pathname.startsWith("/auth/")) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { t, dir } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [next, setNext] = useState<string | null>(null);
  const [counts, setCounts] = useState<{ unis: number; majors: number; sch: number | null }>({ unis: 40, majors: 32, sch: null });

  useEffect(() => {
    setNext(safeNextFromLocation());
    // Live counts instead of the old hardcoded 35 / 20.
    Promise.all([
      supabase.from("universities").select("id", { count: "exact", head: true }).eq("is_active", true),
      supabase.from("majors").select("id", { count: "exact", head: true }),
      // Same definition as the scholarships directory: open today (Beirut).
      supabase.from("scholarships").select("active,deadline").eq("active", true),
    ]).then(([u, m, s]) => {
      const sch = Array.isArray(s.data)
        ? s.data.filter((r) => isOpenItem(r as { active?: boolean; deadline?: string })).length
        : null;
      setCounts((c) => ({ unis: u.count ?? c.unis, majors: m.count ?? c.majors, sch: sch ?? c.sch }));
    }).catch(() => { /* keep defaults */ });
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(t('login.error.invalid'));
      setLoading(false);
      return;
    }
    // An explicit, validated ?next= wins (e.g. back to /quiz/today).
    if (next) { router.push(next); return; }
    // Institution accounts (own/manage an org) land on the org dashboard,
    // never the student view.
    const uid = data?.user?.id;
    if (uid) {
      const orgs = await fetchMyOrgs(uid);
      if (orgs.length > 0) { router.push("/org/dashboard"); return; }
    }
    const role = (data?.user?.app_metadata?.role as string) || data?.user?.user_metadata?.role;
    if (role === 'parent') router.push("/parent/dashboard");
    else router.push("/dashboard");
  }

  async function handleGoogle() {
    await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}` } });
  }

  return (
    <div className="min-h-screen flex" dir={dir}>

      {/* VISUAL PANEL */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-hero text-white relative overflow-hidden items-center justify-center p-12">
        <div className="absolute -top-32 -right-32 w-96 h-96 bg-mint rounded-full blur-3xl opacity-30" />
        <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-accent rounded-full blur-3xl opacity-20" />
        <div className="absolute inset-0 bg-pattern-dots opacity-10" style={{ backgroundSize: '32px 32px' }} />

        <div className="absolute top-16 right-16 text-5xl animate-float">🎓</div>
        <div className="absolute bottom-24 left-20 text-4xl animate-float" style={{ animationDelay: '1s' }}>📚</div>
        <div className="absolute top-1/3 left-12 text-3xl animate-float" style={{ animationDelay: '1.5s' }}>✨</div>

        <div className="relative text-center max-w-md">
          <div className="text-9xl mb-6 animate-float drop-shadow-2xl">👋</div>
          <h2 className="text-4xl font-extrabold mb-4 leading-tight">
            {t('login.visual.greet.1')}
            <br />
            {t('login.visual.greet.2')}
          </h2>
          <p className="text-white/90 text-lg leading-relaxed mb-8">
            {t('login.visual.subtitle')}
          </p>

          <div className="bg-surface/15 backdrop-blur rounded-3xl p-5 border border-white/20 shadow-floaty">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-3xl font-extrabold">{counts.unis}</div>
                <div className="text-xs text-white/80">{t('login.visual.stat.unis')}</div>
              </div>
              <div>
                <div className="text-3xl font-extrabold">{counts.majors}</div>
                <div className="text-xs text-white/80">{t('login.visual.stat.majors')}</div>
              </div>
              <div>
                <div className="text-3xl font-extrabold">{counts.sch ?? "—"}</div>
                <div className="text-xs text-white/80">{t('login.visual.stat.tools')}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FORM PANEL */}
      <div className="flex-1 flex items-center justify-center p-6 bg-bg relative overflow-hidden">
        <div className={`absolute top-0 ${dir === 'rtl' ? 'right-0' : 'left-0'} w-72 h-72 bg-mint rounded-full blur-3xl opacity-30 lg:hidden`} />

        <div className="relative w-full max-w-md">
          <div className="text-center mb-8">
            <Link href="/" className="inline-block mb-6">
              <Logo size={56} showSubtitle={false} />
            </Link>
            <h1 className="h2 mb-2">{t('login.title')}</h1>
            <p className="text-ink-muted">{t('login.subtitle')}</p>
          </div>

          <div className="card shadow-floaty">
            <button onClick={handleGoogle}
              className="w-full flex items-center justify-center gap-3 border-2 border-border rounded-2xl py-3 font-semibold text-ink hover:bg-bg-soft hover:border-primary transition-all mb-5">
              <svg className="w-5 h-5" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
              {t('login.google')}
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="flex-1 h-px bg-border"></div>
              <span className="text-ink-subtle text-xs font-semibold uppercase">{t('login.or_email')}</span>
              <div className="flex-1 h-px bg-border"></div>
            </div>

            {error && (
              <div role="alert" aria-live="assertive"
                className="bg-danger-light text-danger border border-danger/30 rounded-xl p-3 text-sm mb-4 flex items-center gap-2">
                <span aria-hidden="true">⚠️</span> {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="input-label">{t('login.email_label')}</label>
                <input id="login-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required
                  className="input"
                  placeholder={t('login.email_placeholder')} dir="ltr" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="input-label !mb-0">{t('login.password_label')}</label>
                  <Link href="/auth/forgot" className="text-xs text-primary hover:underline font-semibold">
                    {t('login.forgot')}
                  </Link>
                </div>
                <div className="relative">
                  <input id="login-password" type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required
                    className="input pl-11"
                    placeholder={t('login.password_placeholder')} dir="ltr" />
                  <button type="button" onClick={() => setShowPassword(v => !v)}
                    aria-label={showPassword ? "إخفاء كلمة السر" : "إظهار كلمة السر"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 left-2 my-auto h-8 w-8 flex items-center justify-center rounded-lg text-ink-subtle hover:text-primary hover:bg-bg-soft transition">
                    {showPassword ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    )}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading}
                className="btn-primary w-full py-3.5 disabled:opacity-60">
                {loading ? t('login.submitting') : t('login.submit')}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-ink-muted mt-6">
            {t('login.no_account')}{" "}
            <Link href={next ? `/auth/register?next=${encodeURIComponent(next)}` : "/auth/register"} className="text-primary font-bold hover:text-accent">
              {t('login.create_account')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
