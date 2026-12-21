import type { Queryable } from "../db.js";
import { newId } from "../ids.js";
import { hashPassword, type Role } from "./service.js";

export const SEED_PASSWORD = "catraca123";

export const SEED_USERS: ReadonlyArray<{ name: string; email: string; role: Role }> = [
  { name: "Organizador A", email: "organizador.a@catraca.test", role: "organizer" },
  { name: "Organizador B", email: "organizador.b@catraca.test", role: "organizer" },
  { name: "Participante", email: "participante@catraca.test", role: "participant" },
];

/** Idempotente: rodar de novo restaura as credenciais documentadas e não duplica contas. */
export async function seed(db: Queryable): Promise<void> {
  for (const user of SEED_USERS) {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
       SET name = excluded.name, password_hash = excluded.password_hash, role = excluded.role`,
      [newId("usr"), user.name, user.email, await hashPassword(SEED_PASSWORD), user.role],
    );
  }
}
