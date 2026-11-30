import type { Metadata } from "next";
import { ClubAdmin } from "@/components/admin/club-admin";
import { GeminiSpend } from "@/components/admin/gemini-spend";
import { OwnerTest } from "@/components/admin/owner-test";

export const metadata: Metadata = { title: "Admin · Roslyn Film Analyzer" };

// Admin only: proxy.ts blocks everyone else (members get a 403 page).
export default function AdminPage() {
  return (
    <section>
      <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.02em]">Admin</h1>
      <p className="mt-2 max-w-[38rem] text-muted">Gemini credit and spend, then teams, seasons and schedules. Everything here is stored in the club database.</p>
      <div className="mt-8">
        <h2 className="mb-4 text-xl font-semibold tracking-[-0.01em]">Gemini credit and spend</h2>
        <GeminiSpend />
      </div>
      <div className="mt-12 border-t border-border pt-8">
        <ClubAdmin />
      </div>
      <OwnerTest />
    </section>
  );
}
