import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import Fastify, { type FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { accountRoutes } from "./accounts/routes.js";
import { cancellationRoutes } from "./cancellation/routes.js";
import { checkinRoutes } from "./checkin/routes.js";
import type { Config } from "./config.js";
import { organizerEventRoutes, storefrontRoutes } from "./events/routes.js";
import { html } from "./http/html.js";
import { sendNotFound, sendPage } from "./http/layout.js";
import { registerSession, requireOrganizer } from "./http/session.js";
import { partnerApiRoutes } from "./partner-api/routes.js";
import { ticketingRoutes } from "./ticketing/routes.js";

export interface AppDeps {
  pool: Pool;
  config: Config;
  logger?: boolean;
}

export async function buildApp({
  pool,
  config,
  logger = false,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger && { level: "warn" },
    bodyLimit: 64 * 1024,
    // Id comprido demais também é "inexistente": quem responde é a rota, não o roteador.
    routerOptions: { maxParamLength: 2_000 },
  });

  // Antes do formbody e da sessão: a API só lê JSON, e a chave é conferida antes de tudo.
  await app.register(async (partner) => partnerApiRoutes(partner, pool, config), {
    prefix: "/api/partner",
  });

  await app.register(cookie);
  await app.register(formbody);
  registerSession(app, pool);

  app.setNotFoundHandler(async (request, reply) => sendNotFound(request, reply));
  app.setErrorHandler(async (error: { statusCode?: number }, request, reply) => {
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error(error);
    return sendPage(request, reply, "Erro", html`<h1>Não foi possível concluir</h1>`, status);
  });

  app.get("/saude", async () => {
    await pool.query("SELECT 1");
    return { status: "ok" };
  });

  accountRoutes(app, pool);
  storefrontRoutes(app, pool);
  ticketingRoutes(app, pool, config);

  // Tudo sob /organizador passa pela guarda, inclusive endereço inexistente (R13).
  await app.register(
    async (organizer) => {
      organizer.addHook("onRequest", requireOrganizer);
      organizer.setNotFoundHandler(async (request, reply) => sendNotFound(request, reply));
      organizerEventRoutes(organizer, pool);
      cancellationRoutes(organizer, pool);
      checkinRoutes(organizer, pool);
    },
    { prefix: "/organizador" },
  );

  return app;
}
