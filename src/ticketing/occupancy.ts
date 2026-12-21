import type { Queryable } from "../db.js";
import type { EventStatus } from "../events/event.js";

/** Ingresso que ocupa vaga (R05), para uso em SQL sobre o alias `t`. */
export const OCCUPIES_SEAT = "t.status IN ('pending', 'confirmed')";

/** Dentro de transação, chame só depois de `lockEvent` e em comando separado (I1). */
export async function countOccupied(db: Queryable, eventId: string): Promise<number> {
  const { rows } = await db.query<{ occupied: number }>(
    `SELECT count(*)::int AS occupied FROM tickets t WHERE t.event_id = $1 AND ${OCCUPIES_SEAT}`,
    [eventId],
  );
  return rows[0]?.occupied ?? 0;
}

/** Vagas disponíveis (R05): fonte única para vitrine, API e painel. */
export function availableSeats(
  event: { capacity: number; status: EventStatus },
  occupied: number,
): number {
  return event.status === "cancelled" ? 0 : event.capacity - occupied;
}
