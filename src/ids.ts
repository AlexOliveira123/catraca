import { randomInt } from "node:crypto";

// Sem 0/O, 1/I/L e U: o código do ingresso é lido e digitado por gente na porta.
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const ID_PATTERN = /^[a-z]{3}_[0-9a-z]{1,40}$/;

export function randomString(alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

export function newId(prefix: "usr" | "evt" | "tkt" | "chg"): string {
  return `${prefix}_${randomString(ID_ALPHABET, 12)}`;
}

/** Filtra ids vindos de URL antes do banco (byte nulo, por exemplo, faria o Postgres dar erro). */
export function isId(value: string): boolean {
  return ID_PATTERN.test(value);
}
