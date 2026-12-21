import { newId } from "../ids.js";
import type { ChargeOutcome, PaymentGateway } from "./gateway.js";

// As faixas do brief são 2 a 5 s e 30 a 40 s. A margem absorve o ciclo do worker,
// para o status novo estar visível ainda dentro da faixa.
const FAST_MS = [2_000, 4_500] as const;
const SLOW_MS = [30_500, 39_500] as const;

const RULES: Record<string, { outcome: ChargeOutcome; delay: readonly [number, number] }> = {
  "0001": { outcome: "approved", delay: FAST_MS },
  "0002": { outcome: "declined", delay: FAST_MS },
  "0003": { outcome: "approved", delay: SLOW_MS },
  "0004": { outcome: "declined", delay: SLOW_MS },
};
const DEFAULT_RULE = { outcome: "declined", delay: FAST_MS } as const;

export function simulateResponse(
  cardNumber: string,
  random: () => number = Math.random,
): { outcome: ChargeOutcome; delayMs: number } {
  const { outcome, delay } = RULES[cardNumber.slice(-4)] ?? DEFAULT_RULE;
  return { outcome, delayMs: Math.round(delay[0] + random() * (delay[1] - delay[0])) };
}

/** Grava a resposta já sorteada; o worker entrega quando `respond_at` vence. */
export function createSimulatedGateway(delayScale: number): PaymentGateway {
  return {
    async submit(client, { ticketId, cardNumber }) {
      const { outcome, delayMs } = simulateResponse(cardNumber);
      await client.query(
        `INSERT INTO gateway_charges (id, ticket_id, card_last4, outcome, respond_at)
         VALUES ($1, $2, $3, $4, clock_timestamp() + $5 * interval '1 millisecond')`,
        [newId("chg"), ticketId, cardNumber.slice(-4), outcome, delayMs * delayScale],
      );
    },
  };
}
