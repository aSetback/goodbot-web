import type { Signup } from "@/lib/models";

// The role a player signed up as: the one they picked for this raid with the
// bot's role menu, or else their character's usual role. Same as the bot's
// sign-up post.
export function signupRole(signup: Pick<Signup, "role" | "character">): string | null {
  return signup.role || signup.character?.role || null;
}
