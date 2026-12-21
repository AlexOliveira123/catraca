import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import {
  loadOwnedEvent,
  type ManagementSection,
  sendManagementPage,
} from "../events/management.js";
import { html } from "../http/html.js";
import { cancelEvent } from "./service.js";

/** Registrar dentro do escopo /organizador, que já aplica a guarda de papel. */
export function cancellationRoutes(app: FastifyInstance, pool: Pool): void {
  app.post("/eventos/:id/cancelar", async (request, reply) => {
    const event = await loadOwnedEvent(pool, request, reply);
    if (!event) return reply;
    const result = await cancelEvent(pool, event.id);
    if (result.ok) return reply.redirect(`/organizador/eventos/${event.id}`, 303);
    // Relê: outro cancelamento pode ter passado na frente deste.
    const current = await loadOwnedEvent(pool, request, reply);
    if (!current) return reply;
    const errors = ["Só evento publicado pode ser cancelado."];
    return sendManagementPage(request, reply, { pool, event: current, errors }, 409);
  });
}

export const cancellationSection: ManagementSection = ({ event }) =>
  event.status === "published"
    ? html`<section>
        <h2>Cancelamento</h2>
        <p>O evento sai da venda, os ingressos confirmados são estornados e os pendentes são cancelados. Não dá para desfazer.</p>
        <form method="post" action="/organizador/eventos/${event.id}/cancelar">
          <label class="inline"><input type="checkbox" name="confirm" value="sim" required> Entendi que o cancelamento é irreversível</label>
          <button class="danger">Cancelar evento</button>
        </form>
      </section>`
    : null;
