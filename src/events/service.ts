import type { Pool, PoolClient } from "pg";
import { type Queryable, withTransaction } from "../db.js";
import { isId, newId } from "../ids.js";
import { availableSeats, countOccupied, OCCUPIES_SEAT } from "../ticketing/occupancy.js";
import type { Event, EventInput } from "./event.js";

export const EVENT_COLUMNS = `e.id, e.organizer_id AS "organizerId", e.name, e.starts_at AS "startsAt",
  e.venue, e.capacity, e.price_cents AS "priceCents", e.status`;

export async function createEvent(
  db: Queryable,
  organizerId: string,
  input: EventInput,
): Promise<string> {
  const id = newId("evt");
  await db.query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, organizerId, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
  );
  return id;
}

export async function listOrganizerEvents(db: Queryable, organizerId: string): Promise<Event[]> {
  const { rows } = await db.query<Event>(
    `SELECT ${EVENT_COLUMNS} FROM events e WHERE e.organizer_id = $1 ORDER BY e.created_at DESC, e.id`,
    [organizerId],
  );
  return rows;
}

/** Evento alheio e inexistente são indistinguíveis para quem pergunta (R13). */
export async function findOwnedEvent(
  db: Queryable,
  id: string,
  organizerId: string,
): Promise<Event | null> {
  if (!isId(id)) return null;
  const { rows } = await db.query<Event>(
    `SELECT ${EVENT_COLUMNS} FROM events e WHERE e.id = $1 AND e.organizer_id = $2`,
    [id, organizerId],
  );
  return rows[0] ?? null;
}

/**
 * Trava a linha do evento até o fim da transação e devolve o estado atual dele.
 * Toda escrita que muda ocupação, lotação ou status começa aqui (I1, I2).
 * `share` serve a quem só precisa que o evento não mude, como o check-in.
 */
export async function lockEvent(
  client: PoolClient,
  id: string,
  mode: "update" | "share" = "update",
): Promise<Event | null> {
  if (!isId(id)) return null;
  const { rows } = await client.query<Event>(
    `SELECT ${EVENT_COLUMNS} FROM events e WHERE e.id = $1 FOR ${mode === "update" ? "UPDATE" : "SHARE"}`,
    [id],
  );
  return rows[0] ?? null;
}

export type UpdateResult =
  | { ok: true }
  | { ok: false; reason: "cancelled" }
  | { ok: false; reason: "below_occupied"; occupied: number };

export async function updateEvent(
  pool: Pool,
  id: string,
  input: EventInput,
): Promise<UpdateResult> {
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, id);
    if (!event || event.status === "cancelled") return { ok: false, reason: "cancelled" };
    const occupied = await countOccupied(client, id);
    if (input.capacity < occupied) return { ok: false, reason: "below_occupied", occupied };
    await client.query(
      `UPDATE events SET name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6
       WHERE id = $1`,
      [id, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
    );
    return { ok: true };
  });
}

/** Só rascunho é publicado: cancelado não volta (R11). */
export async function publishEvent(db: Queryable, id: string): Promise<boolean> {
  const { rowCount } = await db.query(
    "UPDATE events SET status = 'published' WHERE id = $1 AND status = 'draft'",
    [id],
  );
  return rowCount === 1;
}

export interface EventOnSale extends Event {
  availableSeats: number;
}

const ON_SALE = `
  SELECT ${EVENT_COLUMNS},
    (SELECT count(*)::int FROM tickets t WHERE t.event_id = e.id AND ${OCCUPIES_SEAT}) AS occupied
  FROM events e WHERE e.status = 'published'`;

type OnSaleRow = Event & { occupied: number };

const toEventOnSale = ({ occupied, ...event }: OnSaleRow): EventOnSale => ({
  ...event,
  availableSeats: availableSeats(event, occupied),
});

/** Fonte única de "à venda" para a vitrine e para a API de parceiros (R02). */
export async function listEventsOnSale(db: Queryable): Promise<EventOnSale[]> {
  const { rows } = await db.query<OnSaleRow>(`${ON_SALE} ORDER BY e.starts_at, e.id`);
  return rows.map(toEventOnSale);
}

export async function findEventOnSale(db: Queryable, id: string): Promise<EventOnSale | null> {
  if (!isId(id)) return null;
  const { rows } = await db.query<OnSaleRow>(`${ON_SALE} AND e.id = $1`, [id]);
  return rows[0] ? toEventOnSale(rows[0]) : null;
}
