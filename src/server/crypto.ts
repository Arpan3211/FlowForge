import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface EncryptionKey {
  id: string;
  key: Buffer;
}

/** `id:base64` pairs, comma separated. The first one encrypts. */
export function parseKeys(text: string): EncryptionKey[] {
  return text.split(",").map((entry) => {
    const [id = "", encoded = ""] = entry.trim().split(":");
    const key = Buffer.from(encoded, "base64");
    if (!/^[A-Za-z0-9_-]{1,16}$/.test(id) || key.length !== 32) {
      throw new Error("each key is written id:base64, with 32 random bytes");
    }
    return { id, key };
  });
}

const ENVELOPE = /^enc:([A-Za-z0-9_-]+):([A-Za-z0-9_-]+):([A-Za-z0-9_-]+):([A-Za-z0-9_-]*)$/;

/**
 * AES-256-GCM. Each value names its key, so a new key can be added in front and
 * old values stay readable. The owner is authenticated with the value, so a
 * value copied into another account cannot be opened there.
 */
export function createCipherBox(keys: EncryptionKey[]) {
  return {
    seal(text: string, owner: string): string {
      const { id, key } = keys[0]!;
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(owner));
      const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      const parts = [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url"));
      return `enc:${id}:${parts.join(":")}`;
    },
    /** Text that is not sealed is returned as it is. Throws if it cannot open. */
    open(value: string, owner: string): string {
      const match = ENVELOPE.exec(value);
      if (!match) return value;
      const [, id, iv, tag, data] = match;
      const key = keys.find((item) => item.id === id)?.key;
      if (!key) throw new Error("No key for this value");
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv!, "base64url"), {
        authTagLength: 16,
      })
        .setAAD(Buffer.from(owner))
        .setAuthTag(Buffer.from(tag!, "base64url"));
      return decipher.update(data!, "base64url", "utf8") + decipher.final("utf8");
    },
  };
}

export type CipherBox = ReturnType<typeof createCipherBox>;
