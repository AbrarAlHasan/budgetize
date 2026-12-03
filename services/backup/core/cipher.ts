/**
 * The same value format as services/encryption.ts: base64(iv[16] + data XOR key XOR iv).
 * Kept here, free of native imports, so a backup can be decrypted with the key it
 * was made with without touching this device's key. A test checks both agree.
 */
const IV_SIZE = 16;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const CHUNK_SIZE = 0x8000;

export function hexToKey(hex: string): Uint8Array | null {
  const clean = hex.trim();
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(clean)) {
    return null;
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function xor(data: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = data[i] ^ key[i % key.length] ^ iv[i % iv.length];
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE));
  }
  return btoa(binary);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

export function encryptValue(
  value: string,
  key: Uint8Array,
  iv: Uint8Array,
): string {
  if (!value) {
    return value;
  }
  const data = xor(new TextEncoder().encode(value), key, iv);
  const combined = new Uint8Array(iv.length + data.length);
  combined.set(iv, 0);
  combined.set(data, iv.length);
  return toBase64(combined);
}

/**
 * Strict decrypt: returns null unless the value really is ciphertext that
 * yields valid UTF-8. It never turns unexpected input into a different string.
 */
export function tryDecryptValue(value: string, key: Uint8Array): string | null {
  if (value.length % 4 !== 0 || !BASE64_PATTERN.test(value)) {
    return null;
  }
  const binary = atob(value);
  if (binary.length <= IV_SIZE) {
    return null;
  }
  const combined = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    combined[i] = binary.charCodeAt(i);
  }
  const bytes = xor(combined.subarray(IV_SIZE), key, combined.subarray(0, IV_SIZE));
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  return sameBytes(new TextEncoder().encode(text), bytes) ? text : null;
}

export { IV_SIZE };
