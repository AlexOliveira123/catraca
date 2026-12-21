import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { findSessionUser, type User } from "../accounts/service.js";
import { html } from "./html.js";
import { sendPage } from "./layout.js";

export const SESSION_COOKIE = "catraca_session";

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
  }
}

/** Chamar no app raiz, antes das rotas: hooks e decorators valem para todos os módulos. */
export function registerSession(app: FastifyInstance, pool: Pool): void {
  app.decorateRequest("user", null);

  app.addHook("onRequest", async (request, reply) => {
    if (request.method !== "GET" && request.method !== "HEAD" && isForeignOrigin(request)) {
      return sendPage(request, reply, "Proibido", html`<h1>Requisição recusada</h1>`, 403);
    }
    const token = request.cookies[SESSION_COOKIE];
    if (token) request.user = await findSessionUser(pool, token);
  });
}

function isForeignOrigin(request: FastifyRequest): boolean {
  const origin = request.headers.origin;
  if (!origin) return false;
  return !URL.canParse(origin) || new URL(origin).host !== request.headers.host;
}

function redirectToLogin(reply: FastifyReply, next: string) {
  return reply.redirect(`/entrar?next=${encodeURIComponent(next)}`, 303);
}

export async function requireOrganizer(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user) {
    return redirectToLogin(reply, request.method === "GET" ? request.url : "/organizador");
  }
  if (request.user.role !== "organizer") return sendForbidden(request, reply);
}

export async function requireParticipant(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user) {
    // Depois do login volta para a página do evento, não para a ação de compra.
    const next = request.url.replace(/\/comprar$/, "");
    return redirectToLogin(reply, next);
  }
  if (request.user.role !== "participant") return sendForbidden(request, reply);
}

function sendForbidden(request: FastifyRequest, reply: FastifyReply) {
  return sendPage(
    request,
    reply,
    "Acesso negado",
    html`<h1>Acesso negado</h1><p>Sua conta não tem acesso a esta página.</p>`,
    403,
  );
}
