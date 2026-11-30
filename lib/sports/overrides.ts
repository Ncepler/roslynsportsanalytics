// One-line model swaps. The generated registry takes each sport's model from the doc table;
// put a sport id here to run it on a different model id from lib/sports/models.ts, e.g.
//   basketball: "gemini-3.5-flash-lite",
// (This file is hand-edited and is not touched by `npm run build:sports`.)
export const MODEL_OVERRIDES: Record<string, string> = {};

/**
 * One model for every sport (Noah, Nov 30: "use Lite"). Set to null to go back to each sport's own default from the
 * doc table (basketball and lacrosse: gemini-3.8-flash). A sport in MODEL_OVERRIDES above still wins. The cost
 * estimates, the Admin spend page and the requests themselves all follow this one setting; the GEMINI_MODEL env var,
 * when set, still overrides it on the server.
 */
export const ALL_SPORTS_MODEL: string | null = "gemini-3.5-flash-lite";
