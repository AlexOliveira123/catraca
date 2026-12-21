import type { Pool } from "pg";
import { withTransaction } from "../db.js";
import { settleTicket } from "../ticketing/service.js";
import type { ChargeOutcome } from "./gateway.js";

const POLL_MS = 200;
const LANES = 4;

/** Entrega uma resposta vencida. Uma por transação: nunca segura dois ingressos travados. */
async function deliverNext(pool: Pool): Promise<boolean> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ id: string; ticketId: string; outcome: ChargeOutcome }>(
      `SELECT id, ticket_id AS "ticketId", outcome FROM gateway_charges
       WHERE delivered_at IS NULL AND respond_at <= clock_timestamp()
       ORDER BY respond_at LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    const charge = rows[0];
    if (!charge) return false;
    await settleTicket(client, charge.ticketId, charge.outcome);
    await client.query(
      "UPDATE gateway_charges SET delivered_at = clock_timestamp() WHERE id = $1",
      [charge.id],
    );
    return true;
  });
}

/** Várias em paralelo: `SKIP LOCKED` impede que duas filas peguem a mesma resposta. */
export async function deliverDueResponses(pool: Pool): Promise<number> {
  const drain = async () => {
    let delivered = 0;
    while (await deliverNext(pool)) delivered++;
    return delivered;
  };
  const lanes = await Promise.all(Array.from({ length: LANES }, drain));
  return lanes.reduce((total, delivered) => total + delivered, 0);
}

/** Devolve a função que para o worker e espera o ciclo em andamento terminar. */
export function startGatewayWorker(pool: Pool): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let cycle: Promise<void> = Promise.resolve();

  const run = async () => {
    try {
      await deliverDueResponses(pool);
    } catch (error) {
      // A cobrança continua pendente no banco; o próximo ciclo tenta de novo.
      console.error("entrega de respostas do gateway falhou", error);
    }
    if (!stopped) timer = setTimeout(schedule, POLL_MS);
  };
  const schedule = () => {
    cycle = run();
  };
  schedule();

  return async () => {
    stopped = true;
    clearTimeout(timer);
    await cycle;
  };
}
