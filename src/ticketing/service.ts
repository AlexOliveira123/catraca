import type { Pool, PoolClient } from "pg";
import { type Queryable, withTransaction } from "../db.js";
import { lockEvent } from "../events/service.js";
import type { ChargeOutcome, PaymentGateway } from "../gateway/gateway.js";
import { CODE_ALPHABET, isId, newId, randomString } from "../ids.js";
import { availableSeats, countOccupied } from "./occupancy.js";

export type TicketStatus = "pending" | "confirmed" | "declined" | "cancelled" | "refunded";

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  pending: "pendente",
  confirmed: "confirmado",
  declined: "recusado",
  cancelled: "cancelado",
  refunded: "estornado",
};

/** Exatamente 16 dígitos ASCII. Quem chama `purchaseTicket` valida antes. */
export const CARD_NUMBER = /^[0-9]{16}$/;

const CODE_LENGTH = 8;

export interface Ticket {
  id: string;
  code: string;
  eventId: string;
  status: TicketStatus;
  checkedIn: boolean;
}

/** Participante na vitrine tem conta; comprador da API só tem e-mail. */
export type Buyer =
  { channel: "storefront"; userId: string; email: string } | { channel: "partner"; email: string };

export type PurchaseResult =
  | { ok: true; ticket: { id: string; code: string; status: "pending" } }
  | { ok: false; reason: "event_not_available" | "sold_out" };

/**
 * Compra de um ingresso, para os dois canais (I5).
 *
 * A trava do evento põe em fila as compras do mesmo evento. A contagem vem em
 * outro comando porque em READ COMMITTED cada comando lê um snapshot novo:
 * depois da trava, ela enxerga tudo que a compra anterior gravou (R07).
 */
export async function purchaseTicket(
  pool: Pool,
  gateway: PaymentGateway,
  purchase: { eventId: string; buyer: Buyer; cardNumber: string },
): Promise<PurchaseResult> {
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, purchase.eventId);
    if (event?.status !== "published") return { ok: false, reason: "event_not_available" };
    if (availableSeats(event, await countOccupied(client, event.id)) <= 0) {
      return { ok: false, reason: "sold_out" };
    }
    const ticket = await insertTicket(client, event, purchase.buyer);
    await gateway.submit(client, { ticketId: ticket.id, cardNumber: purchase.cardNumber });
    return { ok: true, ticket: { ...ticket, status: "pending" } };
  });
}

async function insertTicket(
  client: PoolClient,
  event: { id: string; priceCents: number },
  buyer: Buyer,
): Promise<{ id: string; code: string }> {
  const id = newId("tkt");
  const userId = buyer.channel === "storefront" ? buyer.userId : null;
  for (;;) {
    const code = randomString(CODE_ALPHABET, CODE_LENGTH);
    const { rowCount } = await client.query(
      `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING`,
      [id, code, event.id, userId, buyer.email, buyer.channel, event.priceCents],
    );
    if (rowCount === 1) return { id, code };
  }
}

/**
 * Resposta do gateway (R08). Só altera ingresso pendente: os demais status já
 * são finais, inclusive os que vieram do cancelamento do evento (I3, R11).
 */
export async function settleTicket(
  db: Queryable,
  ticketId: string,
  outcome: ChargeOutcome,
): Promise<boolean> {
  const { rowCount } = await db.query(
    "UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'",
    [ticketId, outcome === "approved" ? "confirmed" : "declined"],
  );
  return rowCount === 1;
}

/** Ingresso de qualquer canal de venda. */
export async function findTicket(db: Queryable, id: string): Promise<Ticket | null> {
  if (!isId(id)) return null;
  const { rows } = await db.query<Ticket>(
    `SELECT id, code, event_id AS "eventId", status, checked_in_at IS NOT NULL AS "checkedIn"
     FROM tickets WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export interface MyTicket extends Ticket {
  eventName: string;
  startsAt: Date;
  venue: string;
  priceCents: number;
}

export async function listMyTickets(db: Queryable, userId: string): Promise<MyTicket[]> {
  const { rows } = await db.query<MyTicket>(
    `SELECT t.id, t.code, t.event_id AS "eventId", t.status, t.checked_in_at IS NOT NULL AS "checkedIn",
       t.price_cents AS "priceCents", e.name AS "eventName", e.starts_at AS "startsAt", e.venue
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1 ORDER BY t.created_at DESC, t.id`,
    [userId],
  );
  return rows;
}
