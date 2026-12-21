import type { FastifyReply, FastifyRequest } from "fastify";
import { type Html, html } from "./html.js";

const STYLE = html`<style>
  :root { color-scheme: light; --ink: #1d2430; --line: #d5dae1; --accent: #0b5c4f; --bad: #a3201d; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: var(--ink); background: #f7f8f9; }
  header { background: #fff; border-bottom: 1px solid var(--line); }
  header nav, main { max-width: 860px; margin: 0 auto; padding: 1rem; }
  header nav { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
  header .brand { font-weight: 700; margin-right: auto; color: var(--ink); text-decoration: none; }
  a { color: var(--accent); }
  section, .card { background: #fff; border: 1px solid var(--line); border-radius: 8px; padding: 1rem; margin: 0 0 1rem; }
  h2 { margin-top: 0; }
  label { display: block; margin: .75rem 0; }
  label.inline { display: flex; gap: .5rem; align-items: center; }
  input:not([type=checkbox]) { display: block; width: 100%; max-width: 26rem; padding: .5rem; font: inherit; border: 1px solid #98a1ad; border-radius: 6px; }
  button { font: inherit; padding: .5rem 1rem; border: 0; border-radius: 6px; background: var(--accent); color: #fff; cursor: pointer; }
  button.danger { background: var(--bad); }
  button.link { background: none; color: var(--accent); padding: 0; text-decoration: underline; }
  form.inline { display: inline; }
  [role=alert] { border-left: 4px solid var(--bad); background: #fff; padding: .5rem 1rem; }
  [role=status] { border-left: 4px solid var(--accent); background: #fff; padding: .5rem 1rem; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: .5rem; border-bottom: 1px solid var(--line); }
  dl.numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 1rem; margin: 0; }
  dl.numbers dd { margin: 0; font-size: 1.4rem; font-weight: 600; }
  code { font-size: 1.05em; }
</style>`;

export function page(request: FastifyRequest, title: string, body: Html): string {
  const user = request.user;
  return html`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · Catraca</title>
  ${STYLE}
</head>
<body>
  <header><nav>
    <a class="brand" href="/">Catraca</a>
    <a href="/">Eventos</a>
    ${user?.role === "participant" && html`<a href="/meus-ingressos">Meus ingressos</a>`}
    ${user?.role === "organizer" && html`<a href="/organizador">Área do organizador</a>`}
    ${
      user
        ? html`<span>${user.name}</span>
          <form class="inline" method="post" action="/sair"><button class="link">Sair</button></form>`
        : html`<a href="/entrar">Entrar</a> <a href="/cadastro">Criar conta</a>`
    }
  </nav></header>
  <main>${body}</main>
</body>
</html>`.toString();
}

export function sendPage(
  request: FastifyRequest,
  reply: FastifyReply,
  title: string,
  body: Html,
  status = 200,
): FastifyReply {
  return reply
    .code(status)
    .header("cache-control", "no-store")
    .type("text/html; charset=utf-8")
    .send(page(request, title, body));
}

export function sendNotFound(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendPage(
    request,
    reply,
    "Não encontrado",
    html`<h1>Não encontrado</h1><p>Este endereço não existe ou não está disponível para você.</p>`,
    404,
  );
}

export function errorList(errors: string[]): Html | null {
  if (errors.length === 0) return null;
  return html`<div role="alert">${errors.map((error) => html`<p>${error}</p>`)}</div>`;
}
