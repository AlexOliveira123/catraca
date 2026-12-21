import type { Pool } from "pg";
import { withTransaction } from "../db.js";
import { lockEvent } from "../events/service.js";

export type CancelResult = { ok: true } | { ok: false; reason: "not_published" };

/**
 * Cancela o evento e resolve os ingressos na mesma transação (R11).
 *
 * A compra espera a trava do evento e, ao entrar, já o encontra cancelado. A
 * liquidação não trava o evento: se ela gravar antes, o UPDATE espera a linha e
 * reavalia o status novo; se vier depois, não acha mais `pending` (I3).
 * `checked_in_at` fica como histórico.
 */
export async function cancelEvent(pool: Pool, eventId: string): Promise<CancelResult> {
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, eventId);
    if (event?.status !== "published") return { ok: false, reason: "not_published" };
    await client.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [event.id]);
    await client.query(
      `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
       WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [event.id],
    );
    return { ok: true };
  });
}
