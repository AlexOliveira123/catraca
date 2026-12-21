import type { Pool } from "pg";
import { withTransaction } from "../db.js";
import { lockEvent } from "../events/service.js";
import type { Ticket } from "../ticketing/service.js";
import { type CheckinOutcome, decideCheckin, normalizeCode } from "./checkin.js";

/**
 * Check-in de um código no evento. Quem chama já garantiu o dono do evento.
 *
 * O evento fica em `FOR SHARE`: portas diferentes não se bloqueiam, mas um
 * cancelamento não entra no meio (I2). O ingresso fica em `FOR UPDATE`: o segundo
 * leitor do mesmo código espera o primeiro e já lê o `checked_in_at` gravado.
 */
export async function checkIn(pool: Pool, eventId: string, text: string): Promise<CheckinOutcome> {
  const code = normalizeCode(text);
  if (!code) return "invalid_ticket";
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, eventId, "share");
    if (!event) return "invalid_ticket";
    const { rows } = await client.query<Pick<Ticket, "id" | "eventId" | "status" | "checkedIn">>(
      `SELECT id, event_id AS "eventId", status, checked_in_at IS NOT NULL AS "checkedIn"
       FROM tickets WHERE code = $1 FOR UPDATE`,
      [code],
    );
    const ticket = rows[0] ?? null;
    const outcome = decideCheckin({ ticket, eventId: event.id, eventStatus: event.status });
    if (ticket && outcome === "admitted") {
      await client.query("UPDATE tickets SET checked_in_at = now() WHERE id = $1", [ticket.id]);
    }
    return outcome;
  });
}
