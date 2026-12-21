import type { Queryable } from "../db.js";
import type { Event } from "../events/event.js";
import { availableSeats } from "../ticketing/occupancy.js";

export interface Dashboard {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

type Counts = Omit<Dashboard, "availableSeats" | "revenueCents"> & {
  capacity: number;
  status: Event["status"];
  revenueCents: string;
};

/**
 * Painel do evento (R12). Um comando só: lotação, status e ingressos saem do
 * mesmo snapshot, então os números fecham entre si mesmo durante uma rajada.
 */
export async function getDashboard(db: Queryable, eventId: string): Promise<Dashboard> {
  const { rows } = await db.query<Counts>(
    `SELECT e.capacity, e.status,
       count(*) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
       count(*) FILTER (WHERE t.status = 'pending')::int AS pending,
       count(*) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int AS "checkedIn",
       count(*) FILTER (WHERE t.status = 'refunded')::int AS refunded,
       coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0) AS "revenueCents"
     FROM events e LEFT JOIN tickets t ON t.event_id = e.id
     WHERE e.id = $1 GROUP BY e.id`,
    [eventId],
  );
  const row = rows[0];
  if (!row) throw new Error(`evento ${eventId} não existe`);
  return {
    confirmed: row.confirmed,
    pending: row.pending,
    checkedIn: row.checkedIn,
    refunded: row.refunded,
    availableSeats: availableSeats(row, row.confirmed + row.pending),
    // sum() de integer volta como bigint, que o driver entrega em texto.
    revenueCents: Number(row.revenueCents),
  };
}
