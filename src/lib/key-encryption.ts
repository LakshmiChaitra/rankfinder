import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Provider } from '../types';

function encryptionKey() {
  const value = Buffer.from(process.env.RANKFINDER_KEY_ENCRYPTION_KEY ?? '', 'base64');
  if (value.length !== 32) throw new Error('RankFinder encryption configuration is missing.');
  return value;
}

export function encryptKey(owner: string, provider: Provider, key: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`rankfinder:v1:${owner}:${provider}`));
  const encrypted = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
}

export function decryptKey(owner: string, provider: Provider, value: string) {
  const [version, nonce, tag, encrypted] = value.split('.');
  if (version !== 'v1' || !nonce || !tag || !encrypted) throw new Error('Unsupported key record.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(nonce, 'base64'));
  decipher.setAAD(Buffer.from(`rankfinder:v1:${owner}:${provider}`));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8');
}
