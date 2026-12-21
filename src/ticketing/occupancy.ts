import type { Queryable } from "../db.js";

/** Vagas ocupadas (R05). Até F03 existir, ninguém ocupa vaga. */
export async function countOccupied(_db: Queryable, _eventId: string): Promise<number> {
  return 0;
}
