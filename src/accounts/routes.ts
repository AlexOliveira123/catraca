import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { html } from "../http/html.js";
import { errorList, sendPage } from "../http/layout.js";
import { SESSION_COOKIE } from "../http/session.js";
import { field } from "../validation.js";
import {
  authenticate,
  createSession,
  deleteSession,
  registerParticipant,
  type User,
} from "./service.js";

export function accountRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/cadastro", async (request, reply) => sendRegisterForm(request, reply, {}));

  app.post("/cadastro", async (request, reply) => {
    const input = {
      name: field(request.body, "name"),
      email: field(request.body, "email"),
      password: rawField(request.body, "password"),
    };
    const result = await registerParticipant(pool, input);
    if (!result.ok) return sendRegisterForm(request, reply, input, result.errors);
    return startSession(reply, pool, result.user, "/");
  });

  app.get("/entrar", async (request, reply) =>
    sendLoginForm(request, reply, field(request.query, "next")),
  );

  app.post("/entrar", async (request, reply) => {
    const next = field(request.body, "next");
    const email = field(request.body, "email");
    const user = await authenticate(pool, email, rawField(request.body, "password"));
    if (!user) return sendLoginForm(request, reply, next, email, ["E-mail ou senha incorretos."]);
    const home = user.role === "organizer" ? "/organizador" : "/";
    return startSession(reply, pool, user, localPath(next) ?? home);
  });

  app.post("/sair", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await deleteSession(pool, token);
    return reply.clearCookie(SESSION_COOKIE, { path: "/" }).redirect("/", 303);
  });
}

/** Senha não passa por trim: espaço nas pontas faz parte dela. */
function rawField(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | null | undefined)?.[name];
  return typeof value === "string" ? value : "";
}

/** Só caminho do próprio site; `//host` e `/\host` levariam o navegador para fora. */
export function localPath(next: string): string | null {
  return /^\/(?![/\\])[\x21-\x7e]*$/.test(next) ? next : null;
}

async function startSession(reply: FastifyReply, pool: Pool, user: User, to: string) {
  const token = await createSession(pool, user.id);
  return reply
    .setCookie(SESSION_COOKIE, token, { path: "/", httpOnly: true, sameSite: "lax" })
    .redirect(to, 303);
}

function sendRegisterForm(
  request: FastifyRequest,
  reply: FastifyReply,
  values: { name?: string; email?: string },
  errors: string[] = [],
) {
  return sendPage(
    request,
    reply,
    "Criar conta",
    html`<h1>Criar conta</h1>
      ${errorList(errors)}
      <form method="post" action="/cadastro">
        <label>Nome <input name="name" value="${values.name}" required autocomplete="name"></label>
        <label>E-mail <input name="email" type="email" value="${values.email}" required autocomplete="email"></label>
        <label>Senha <input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
        <button>Criar conta</button>
      </form>`,
    errors.length > 0 ? 422 : 200,
  );
}

function sendLoginForm(
  request: FastifyRequest,
  reply: FastifyReply,
  next: string,
  email = "",
  errors: string[] = [],
) {
  return sendPage(
    request,
    reply,
    "Entrar",
    html`<h1>Entrar</h1>
      ${errorList(errors)}
      <form method="post" action="/entrar">
        <input type="hidden" name="next" value="${next}">
        <label>E-mail <input name="email" type="email" value="${email}" required autocomplete="email"></label>
        <label>Senha <input name="password" type="password" required autocomplete="current-password"></label>
        <button>Entrar</button>
      </form>
      <p>Ainda não tem conta? <a href="/cadastro">Criar conta</a></p>`,
    errors.length > 0 ? 401 : 200,
  );
}
