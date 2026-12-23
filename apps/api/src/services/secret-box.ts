import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const CIPHER = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export interface SecretBox {
  lock: (secret: string, ownerId: string) => string;
  open: (locked: string, ownerId: string) => string;
}

// Encrypts signing secrets, so a copy of the database is not enough to read
// them. Each one is tied to the id it belongs to and opens for no other.
export function createSecretBox(password: string): SecretBox {
  const key = Buffer.from(hkdfSync("sha256", password, "", "relaymark signing secrets", 32));
  return {
    lock(secret, ownerId) {
      const nonce = randomBytes(NONCE_BYTES);
      const cipher = createCipheriv(CIPHER, key, nonce).setAAD(Buffer.from(ownerId));
      const text = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), text]).toString("base64url");
    },
    open(locked, ownerId) {
      const bytes = Buffer.from(locked, "base64url");
      const textStart = NONCE_BYTES + TAG_BYTES;
      const decipher = createDecipheriv(CIPHER, key, bytes.subarray(0, NONCE_BYTES), { authTagLength: TAG_BYTES })
        .setAAD(Buffer.from(ownerId))
        .setAuthTag(bytes.subarray(NONCE_BYTES, textStart));
      return Buffer.concat([decipher.update(bytes.subarray(textStart)), decipher.final()]).toString("utf8");
    },
  };
}
