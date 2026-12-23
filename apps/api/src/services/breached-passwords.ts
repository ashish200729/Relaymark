import { createHash } from "node:crypto";

const TIMEOUT_MS = 2_000;

// Asks Have I Been Pwned whether a password has leaked before. Only the first
// five characters of its hash are sent, which match hundreds of passwords. If
// the service is down the password is accepted, so nobody is locked out by it.
export async function isBreachedPassword(password: string): Promise<boolean> {
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const matches = (await response.text()).split("\r\n");
    // Lines with a count of 0 are padding.
    return matches.some((line) => line.startsWith(`${hash.slice(5)}:`) && !line.endsWith(":0"));
  } catch {
    return false;
  }
}
