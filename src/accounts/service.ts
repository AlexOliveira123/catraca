import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Queryable } from "../db.js";
import { newId } from "../ids.js";
import { isEmail, isShortText } from "../validation.js";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;
const KEY_LENGTH = 32;
const SESSION_DAYS = 7;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

export type Role = "organizer" | "participant";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LENGTH);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = "", key = ""] = stored.split(":");
  const actual = await scryptAsync(password, Buffer.from(salt, "hex"), KEY_LENGTH);
  const expected = Buffer.from(key, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export type RegisterResult = { ok: true; user: User } | { ok: false; errors: string[] };

/** O papel é fixo: o produto não tem caminho para criar organizador (R13). */
export async function registerParticipant(
  db: Queryable,
  input: { name: string; email: string; password: string },
): Promise<RegisterResult> {
  const errors: string[] = [];
  if (!isShortText(input.name)) errors.push("Informe o nome.");
  if (!isEmail(input.email)) errors.push("Informe um e-mail válido.");
  if (input.password.length < MIN_PASSWORD || input.password.length > MAX_PASSWORD) {
    errors.push(`A senha precisa ter de ${MIN_PASSWORD} a ${MAX_PASSWORD} caracteres.`);
  }
  if (errors.length > 0) return { ok: false, errors };

  const user: User = {
    id: newId("usr"),
    name: input.name,
    email: input.email.toLowerCase(),
    role: "participant",
  };
  const { rowCount } = await db.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO NOTHING`,
    [user.id, user.name, user.email, await hashPassword(input.password), user.role],
  );
  if (rowCount === 0) return { ok: false, errors: ["Já existe uma conta com este e-mail."] };
  return { ok: true, user };
}

let decoyHash: Promise<string> | undefined;

export async function authenticate(
  db: Queryable,
  email: string,
  password: string,
): Promise<User | null> {
  const { rows } = isEmail(email)
    ? await db.query<User & { password_hash: string }>(
        "SELECT id, name, email, role, password_hash FROM users WHERE email = $1",
        [email.toLowerCase()],
      )
    : { rows: [] };
  const row = rows[0];
  // Sem conta, gasta o mesmo tempo: a duração não revela se o e-mail existe.
  decoyHash ??= hashPassword("sem conta");
  const valid = await verifyPassword(password, row?.password_hash ?? (await decoyHash));
  if (!row || !valid) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(db: Queryable, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [tokenHash(token), userId, SESSION_DAYS],
  );
  return token;
}

export async function findSessionUser(db: Queryable, token: string): Promise<User | null> {
  const { rows } = await db.query<User>(
    `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash(token)],
  );
  return rows[0] ?? null;
}

export async function deleteSession(db: Queryable, token: string): Promise<void> {
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash(token)]);
}
