// Collects digits typed on the page (outside any input) so a typed owner code can be sent to the server.
// The code itself is never known here: the server compares it (POST /api/admin/unlock, admin only).
export const CODE_LENGTH = 10;
/** Digits typed more than this long apart start a new attempt. */
export const CODE_GAP_MS = 3000;

export type TypedCode = { digits: string; at: number };

/** Feeds one key press. `submit` is set when the buffer just reached CODE_LENGTH digits (and the buffer then starts over). */
export function typeKey(state: TypedCode, key: string, now: number): { state: TypedCode; submit: string | null } {
  if (!/^[0-9]$/.test(key)) return { state: { digits: "", at: now }, submit: null };
  const digits = (now - state.at > CODE_GAP_MS ? "" : state.digits) + key;
  if (digits.length >= CODE_LENGTH) return { state: { digits: "", at: now }, submit: digits.slice(-CODE_LENGTH) };
  return { state: { digits, at: now }, submit: null };
}
