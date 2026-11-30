import { NextResponse } from "next/server";
import { adminGuarded, readJson } from "@/lib/api";
import { creditBody, parse } from "@/lib/db/schemas";
import { addCreditEntry } from "@/lib/db/usage";

// Admin typed money added ("top_up") or the balance Google's console shows right now ("balance_check"). The app
// can't read Google's balance, so "credit left" on the Admin page is built from these entries and the tracked spend.
export async function POST(request: Request) {
  return adminGuarded(request, async () => {
    const input = parse(creditBody, await readJson(request));
    await addCreditEntry(input);
    return NextResponse.json({ ok: true }, { status: 201 });
  });
}
