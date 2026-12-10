import { cookies } from "next/headers";

// Test teams (gender "test") are hidden from members until the owner code is typed. This cookie only
// decides what the lists show; it opens nothing (every team page is open to any signed-in member anyway).
export const SHOW_TEST_COOKIE = "show_test";

export async function showTestTeams(): Promise<boolean> {
  return (await cookies()).get(SHOW_TEST_COOKIE)?.value === "1";
}
