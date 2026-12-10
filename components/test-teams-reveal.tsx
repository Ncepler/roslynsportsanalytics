"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { typeKey, type TypedCode } from "@/lib/client/typed-code";

// Typing the owner code (10 digits, outside any text box) anywhere on the site shows the hidden test teams
// in the lists. The server decides: a wrong code does nothing, and it sets a cookie only for the right one.
export function TestTeamsReveal() {
  const router = useRouter();
  const typed = useRef<TypedCode>({ digits: "", at: 0 });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const r = typeKey(typed.current, e.key, Date.now());
      typed.current = r.state;
      if (!r.submit) return;
      void (async () => {
        try {
          const res = (await (await fetch("/api/gemini/unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: r.submit }) })).json()) as { ok?: boolean };
          if (res.ok) router.refresh();
        } catch {
          /* nothing happens on a wrong code, by design */
        }
      })();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}
