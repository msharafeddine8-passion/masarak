"use client";
// Save (this device) · Share (the link holds the choices) · Print, for every journey card.
import { useState } from "react";

export default function PlanActions({ storageKey, query, shareTitle, en }: { storageKey: string; query: string; shareTitle: string; en: boolean }) {
  const [note, setNote] = useState("");
  function save() {
    try { localStorage.setItem(storageKey, query); setNote(en ? "Saved on this device." : "انحفظت على هالجهاز."); }
    catch { setNote(en ? "Could not save here." : "ما قدرنا نحفظ هون."); }
  }
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: shareTitle, url });
      else { await navigator.clipboard.writeText(url); setNote(en ? "Link copied." : "نسخنا الرابط."); }
    } catch { /* cancelled */ }
  }
  return (
    <div className="flex flex-wrap gap-2 mt-4 print:hidden">
      <button onClick={save} className="px-4 py-2 rounded-xl bg-primary text-white font-bold text-sm">{en ? "Save" : "احفظ"}</button>
      <button onClick={share} className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Share" : "شارك"}</button>
      <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Print" : "اطبع"}</button>
      {note && <span role="status" className="text-sm text-ink-subtle self-center">{note}</span>}
    </div>
  );
}

/** Restore journey choices: a full link wins; otherwise what this device saved, with the link's own values on top. */
export function restoreState(storageKey: string, decode: (s: string) => Record<string, string>, must: string): Record<string, string> {
  const fromUrl = decode(window.location.search);
  if (fromUrl[must]) return fromUrl;
  let saved: Record<string, string> = {};
  try { saved = decode(localStorage.getItem(storageKey) || ""); } catch { /* ignore */ }
  return { ...saved, ...fromUrl }; // a link like ?mode=study still wins over what was saved
}
