import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

export const MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024;
export function storageKey(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || '')) throw new Error('Storage key is not configured.');
  return Buffer.from(value, 'hex');
}
export function seal(data, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}
export function open(data, key) {
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
}
