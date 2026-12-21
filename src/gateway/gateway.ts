import type { PoolClient } from "pg";

export type ChargeOutcome = "approved" | "declined";

export interface Charge {
  ticketId: string;
  cardNumber: string;
}

/**
 * Porta do gateway de pagamento. `submit` roda dentro da transação da compra e
 * não espera a resposta: ela chega depois, por `settleTicket`.
 */
export interface PaymentGateway {
  submit(client: PoolClient, charge: Charge): Promise<void>;
}
