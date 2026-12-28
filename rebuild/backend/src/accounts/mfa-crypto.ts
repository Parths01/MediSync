import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  hkdfSync,
} from "node:crypto";
import * as OTPAuth from "otpauth";
export type SealedSecret = {
  encryptedSecret: Buffer;
  iv: Buffer;
  authTag: Buffer;
};
function keyBytes(hex: string) {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("Invalid MFA key");
  return Buffer.from(hex, "hex");
}
function subkey(master: string, label: string) {
  return Buffer.from(
    hkdfSync(
      "sha256",
      keyBytes(master),
      Buffer.from("medisync-demo-mfa-v1"),
      Buffer.from(label),
      32,
    ),
  );
}
const aad = (uid: number) => Buffer.from("medisync-demo-mfa-v1:" + uid, "utf8");
export function sealSecret(
  secret: string,
  key: string,
  uid: number,
): SealedSecret {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", subkey(key, "encryption"), iv);
  cipher.setAAD(aad(uid));
  const encryptedSecret = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return { encryptedSecret, iv, authTag: cipher.getAuthTag() };
}
export function openSecret(
  sealed: SealedSecret,
  key: string,
  uid: number,
): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    subkey(key, "encryption"),
    sealed.iv,
  );
  decipher.setAAD(aad(uid));
  decipher.setAuthTag(sealed.authTag);
  return Buffer.concat([
    decipher.update(sealed.encryptedSecret),
    decipher.final(),
  ]).toString("utf8");
}
export function totp(seed: string, email = "demo") {
  return new OTPAuth.TOTP({
    issuer: "MediSync Demo",
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(seed),
  });
}
export function newSecret() {
  return new OTPAuth.Secret({ size: 20 }).base32;
}
export function acceptedStep(
  seed: string,
  code: string,
  lastStep: number | null,
  now = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const otp = totp(seed),
    delta = otp.validate({ token: code, window: 1, timestamp: now });
  if (delta === null) return null;
  const step = Math.floor(now / 30_000) + delta;
  return lastStep === null || step > lastStep ? step : null;
}
export function normalizedBackup(code: string): string | null {
  const normalized = code.trim().replace(/-/g, "").toUpperCase();
  return /^[A-F0-9]{20}$/.test(normalized) ? normalized : null;
}
export function backupDigest(code: string, key: string, uid: number) {
  const value = normalizedBackup(code);
  if (!value) throw new Error("Invalid backup code shape");
  return createHmac("sha256", subkey(key, "backup-digest"))
    .update("medisync-demo-backup-v1:" + uid + ":" + value)
    .digest("hex");
}
export function createBackupCodes() {
  const result = new Set<string>();
  while (result.size < 8) {
    const raw = randomBytes(10).toString("hex").toUpperCase();
    result.add(raw.match(/.{1,5}/g)!.join("-"));
  }
  return [...result];
}
