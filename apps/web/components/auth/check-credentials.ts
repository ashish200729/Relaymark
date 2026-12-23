import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@relaymark/shared";

export type AuthMode = "sign-in" | "sign-up";

export function checkEmail(email: string): string | undefined {
  if (!email) return "Enter your email.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter an email like name@example.com.";
}

// The rules are for new passwords. Someone signing in with a typing mistake
// needs to hear "incorrect", not a lesson about length.
export function checkPassword(password: string, mode: AuthMode): string | undefined {
  if (!password) return mode === "sign-in" ? "Enter your password." : "Choose a password.";
  if (mode === "sign-in") return;
  const missing = PASSWORD_MIN_LENGTH - password.length;
  if (missing > 0) return `Add ${missing} more ${missing === 1 ? "character" : "characters"}.`;
  if (password.length > PASSWORD_MAX_LENGTH) return `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`;
}
