import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { loadOwnedEvent, sendManagementPage } from "../events/management.js";
import { findOwnedEvent } from "../events/service.js";
import { field } from "../validation.js";
import { CHECKIN_MESSAGE } from "./checkin.js";
import { checkIn } from "./service.js";

/** Registrar dentro do escopo /organizador, que já aplica a guarda de papel. */
export function checkinRoutes(app: FastifyInstance, pool: Pool): void {
  app.post("/eventos/:id/checkin", async (request, reply) => {
    const event = await loadOwnedEvent(pool, request, reply);
    if (!event) return reply;
    const notice = CHECKIN_MESSAGE[await checkIn(pool, event.id, field(request.body, "code"))];
    // Relê: o evento pode ter sido cancelado entre a guarda e o check-in.
    const current = (await findOwnedEvent(pool, event.id, event.organizerId)) ?? event;
    return sendManagementPage(request, reply, { pool, event: current, notice });
  });
}
