import { randomBytes } from "node:crypto";

export { randomUUID } from "node:crypto";

export function getRandomBytes(length: number): Uint8Array {
  return new Uint8Array(randomBytes(length));
}

export async function getRandomBytesAsync(length: number): Promise<Uint8Array> {
  return getRandomBytes(length);
}
