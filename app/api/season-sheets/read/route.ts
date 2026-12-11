import { NextResponse } from "next/server";
import readXlsxFile from "read-excel-file/node";
import { guarded, jsonError } from "@/lib/api";
import { allowAttempt, clientIp } from "@/lib/auth/rate-limit";
import { getTeam } from "@/lib/db/games";
import { parse, sheetReadBody } from "@/lib/db/schemas";
import { generateJsonFromFile, googleErrorOf } from "@/lib/gemini/client";
import { statusOf } from "@/lib/gemini/errors";
import { draftsFromWorkbook } from "@/lib/season-sheets/parse-xlsx";
import { draftsFromPicture, SHEET_PICTURE_PROMPT, SHEET_PICTURE_SCHEMA, sheetVerifyPrompt } from "@/lib/season-sheets/read-picture";
import type { SheetGameDraft } from "@/lib/season-sheets/types";

export const maxDuration = 300; // up to 10 pictures are read one after another

const MAX_BODY_CHARS = 4_500_000; // Vercel's request limit is about 4.5 MB
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Reads uploaded Offense / Defense sheets and returns DRAFTS for a person to check. Excel files are read by code (free);
// pictures and PDFs are read by Gemini (a few cents). Nothing is saved and no file is kept: it lives only in this request.
export async function POST(request: Request) {
  return guarded(request, async () => {
    if (!allowAttempt(`sheet-read:${clientIp(request)}`, 8)) return jsonError(429, "Too many tries. Wait a minute and try again.");
    const raw = await request.text();
    if (raw.length > MAX_BODY_CHARS) return jsonError(413, "Those files are too big. Use files under 3 MB in total, or upload them one at a time.");
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return jsonError(400, "Invalid request.");
    }
    const input = parse(sheetReadBody, body);
    const team = await getTeam(input.team_id);
    if (team.sport !== "basketball") return jsonError(400, "These sheets are for basketball teams.");

    const byLabel = new Map<string, SheetGameDraft>();
    const pictures: SheetGameDraft[] = [];
    const notes: string[] = [];

    for (const file of input.files) {
      if (file.mediaType === XLSX) {
        let sheets;
        try {
          sheets = await readXlsxFile(Buffer.from(file.data, "base64"));
        } catch {
          return jsonError(400, "Couldn't open that Excel file. In Google Sheets use File, Download, Microsoft Excel (.xlsx).");
        }
        const { drafts, skipped } = draftsFromWorkbook(sheets.map((s) => ({ name: s.sheet, data: s.data as unknown[][] })));
        if (drafts.length === 0) notes.push("No filled-in Offense or Defense table was found in that Excel file.");
        if (skipped.length) notes.push(`Left out because they had no numbers or no table: ${skipped.slice(0, 12).join(", ")}${skipped.length > 12 ? "…" : ""}.`);
        for (const d of drafts) {
          const have = byLabel.get(d.label);
          if (!have) byLabel.set(d.label, d);
          else {
            have.offense = d.offense ?? have.offense;
            have.defense = d.defense ?? have.defense;
            have.flags.push(...d.flags);
          }
        }
        continue;
      }
      try {
        const first = await generateJsonFromFile({ prompt: SHEET_PICTURE_PROMPT, mimeType: file.mediaType, data: file.data, schema: SHEET_PICTURE_SCHEMA });
        let found = draftsFromPicture(first);
        try {
          // Second look at the same picture: check every cell and the game name against the first reading.
          found = draftsFromPicture(await generateJsonFromFile({ prompt: sheetVerifyPrompt(first), mimeType: file.mediaType, data: file.data, schema: SHEET_PICTURE_SCHEMA }));
        } catch (err) {
          if ([401, 402, 403, 429].includes(statusOf(err) ?? 0)) throw err;
          notes.push("One picture couldn't be double-checked, so its first reading is shown. Check its numbers carefully.");
        }
        pictures.push(...found);
      } catch (err) {
        if ([401, 402, 403, 429].includes(statusOf(err) ?? 0)) throw err;
        const said = googleErrorOf(err)?.message ?? "";
        console.error("sheet picture read failed:", said || (err instanceof Error ? err.name : "error"));
        notes.push(`Couldn't read one of the pictures${said ? ` (it said: ${said})` : ""}. Try a clearer picture, or upload the downloaded Excel file.`);
      }
    }
    // Pictures of the same game (for example Offense in one screenshot, Defense in another) become one game.
    const mergedPics = new Map<string, SheetGameDraft>();
    const loose: SheetGameDraft[] = [];
    for (const d of pictures) {
      const key = d.label.toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (!key) {
        loose.push(d);
        continue;
      }
      const have = mergedPics.get(key);
      if (!have) mergedPics.set(key, d);
      else {
        have.offense = d.offense ?? have.offense;
        have.defense = d.defense ?? have.defense;
        have.flags.push(...d.flags);
      }
    }
    const games = [...byLabel.values(), ...mergedPics.values(), ...loose].filter((p) => p.offense || p.defense);
    return NextResponse.json({ games, notes });
  });
}
