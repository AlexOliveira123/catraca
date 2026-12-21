// Passos 2 a 16 do Fluxo do avaliador (docs/BRIEF.md) contra o produto no ar.
// Só HTTP, como o avaliador: não importa nada de src/ e não toca no banco.
// Uso: node scripts/fluxo-avaliador.mjs   (WEB, API e KEY são opcionais)
const WEB = process.env.WEB ?? "http://localhost:3000";
const API = process.env.API ?? WEB;
const KEY = process.env.KEY ?? "catraca-parceiro-local";
const PASSWORD = "catraca123";
const RUN = Date.now().toString(36);

let failures = 0;
const expect = (label, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  const detail = ok
    ? ""
    : ` | esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(actual)}`;
  console.log(`  ${ok ? "ok   " : "FALHA"} ${label}${detail}`);
};
const step = (title) => console.log(`\n${title}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const since = (start) => Date.now() - start;

class Browser {
  cookie = "";
  async request(path, form) {
    const response = await fetch(new URL(path, WEB), {
      method: form ? "POST" : "GET",
      headers: { cookie: this.cookie },
      body: form && new URLSearchParams(form),
      redirect: "manual",
    });
    const session = response.headers.getSetCookie().find((c) => c.startsWith("catraca_session="));
    if (session) this.cookie = session.split(";")[0];
    return {
      status: response.status,
      location: response.headers.get("location") ?? "",
      body: await response.text(),
    };
  }
  async login(email) {
    const { status } = await this.request("/entrar", { email, password: PASSWORD });
    if (status !== 303) throw new Error(`login de ${email} respondeu ${status}`);
    return this;
  }
}

const api = async (path, body, key = KEY) => {
  const response = await fetch(`${API}/api/partner${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(key && { "x-api-key": key }),
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};
const card = (ending) => `400000000000${ending}`;
const buy = (eventId, ending, email = "t@example.com") =>
  api(`/events/${eventId}/purchases`, { buyerEmail: email, cardNumber: card(ending) });
const ticketStatus = async (id) => (await api(`/tickets/${id}`)).body.status;
const listed = async (id) => (await api("/events")).body.find((event) => event.id === id);

async function waitFor(read, expected, limitMs) {
  const start = Date.now();
  let value = await read();
  while (value !== expected && since(start) < limitMs) {
    await sleep(200);
    value = await read();
  }
  return value;
}

const inputDate = (days) =>
  new Date(Date.now() + days * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 16);
const eventForm = (name, capacity, price, days = 30) => ({
  name: `${name} ${RUN}`,
  startsAt: inputDate(days),
  venue: "Bar do Teste",
  capacity: String(capacity),
  price,
});
async function createEvent(browser, form, publish = true) {
  const { status, location } = await browser.request("/organizador/eventos/novo", form);
  if (status !== 303) throw new Error(`criação de ${form.name} respondeu ${status}`);
  if (publish) await browser.request(`${location}/publicar`, {});
  return { url: location, id: location.split("/").at(-1), name: form.name };
}

const LABELS = [
  "Confirmados",
  "Pendentes",
  "Check-ins",
  "Vagas disponíveis",
  "Receita",
  "Estornados",
];
async function dashboard(browser, event) {
  const { body } = await browser.request(event.url);
  return LABELS.map(
    (label) => new RegExp(`<dt>${label}</dt>\\s*<dd>([^<]*)</dd>`).exec(body)?.[1] ?? null,
  );
}
const MESSAGES = [
  "Ingresso inválido para este evento",
  "Evento cancelado",
  "Ingresso não confirmado",
  "Ingresso já utilizado",
  "Entrada liberada",
];
async function checkin(browser, event, code) {
  const { body } = await browser.request(`${event.url}/checkin`, { code });
  const notice = /role="status">([^<]*)</.exec(body)?.[1] ?? "";
  return MESSAGES.find((message) => notice === message) ?? `sem mensagem: ${notice}`;
}

const a = await new Browser().login("organizador.a@catraca.test");
const b = await new Browser().login("organizador.b@catraca.test");
const visitor = new Browser();

step("Passo 2: rascunho fora da vitrine e da API");
const e1 = await createEvent(a, eventForm("E1", 2, "100,00"), false);
expect("vitrine sem E1", (await visitor.request("/")).body.includes(e1.name), false);
expect("API sem E1", await listed(e1.id), undefined);

step("Passo 3: data de ontem");
expect(
  "criação rejeitada",
  (await a.request("/organizador/eventos/novo", eventForm("Ontem", 2, "10", -1))).status,
  422,
);

step("Passo 4: publicar E1");
await a.request(`${e1.url}/publicar`, {});
expect("vitrine com E1", (await visitor.request("/")).body.includes(e1.name), true);
const onSale = await listed(e1.id);
expect("availableSeats e priceCents", [onSale?.availableSeats, onSale?.priceCents], [2, 10_000]);

step("Passo 5: conta nova compra na vitrine");
const participant = new Browser();
const account = { name: "Ana Teste", email: `ana.${RUN}@example.com`, password: PASSWORD };
expect("cadastro", (await participant.request("/cadastro", account)).status, 303);
const myTicket = async () => {
  const { body } = await participant.request("/meus-ingressos");
  const row = body.split("<tr>").find((part) => part.includes(e1.name)) ?? "";
  return {
    status: /<td>(pendente|confirmado|recusado|cancelado|estornado)<\/td>/.exec(row)?.[1],
    code: /<code>([^<]+)<\/code>/.exec(row)?.[1],
  };
};
await participant.request(`/eventos/${e1.id}/comprar`, { cardNumber: card("0001") });
const first = await myTicket();
expect("nasce pendente", first.status, "pendente");
expect(
  "confirmado em até 5 s",
  await waitFor(async () => (await myTicket()).status, "confirmado", 5_000),
  "confirmado",
);
const c1 = first.code;

step("Passo 6: compra lenta pela API ocupa a última vaga");
const t2Start = Date.now();
const t2 = await buy(e1.id, "0004", "t2@example.com");
expect("202 pending", [t2.status, t2.body.status], [202, "pending"]);
expect("availableSeats 0", (await listed(e1.id))?.availableSeats, 0);

step("Passo 7: esgotado nos dois canais");
const soldOut = await buy(e1.id, "0001");
expect("409 sold_out", [soldOut.status, soldOut.body], [409, { error: "sold_out" }]);
expect(
  "vitrine esgotada",
  (await participant.request(`/eventos/${e1.id}`)).body.includes("Ingressos esgotados"),
  true,
);
expect(
  "tentativa esgotada",
  (
    await participant.request(`/eventos/${e1.id}/comprar`, { cardNumber: card("0001") })
  ).body.includes("Ingressos esgotados"),
  true,
);
expect("T2 ainda pendente", await ticketStatus(t2.body.ticketId), "pending");

step("Passo 8: recusa lenta libera a vaga (espera 45 s)");
await sleep(45_000 - since(t2Start));
expect("T2 declined", await ticketStatus(t2.body.ticketId), "declined");
expect("availableSeats 1", (await listed(e1.id))?.availableSeats, 1);
const t3 = await buy(e1.id, "0001", "t3@example.com");
expect(
  "T3 confirmed em até 5 s",
  await waitFor(() => ticketStatus(t3.body.ticketId), "confirmed", 5_000),
  "confirmed",
);

step("Passo 9: lotação, preço e painel");
expect(
  "lotação 1 rejeitada",
  (await a.request(e1.url, { ...eventForm("E1", 1, "100,00") })).status,
  409,
);
expect(
  "preço 150 e lotação 3 aceitos",
  (await a.request(e1.url, { ...eventForm("E1", 3, "150,00") })).status,
  303,
);
const t4 = await buy(e1.id, "0001", "t4@example.com");
await waitFor(() => ticketStatus(t4.body.ticketId), "confirmed", 5_000);
expect("painel de E1", await dashboard(a, e1), ["3", "0", "0", "0", "R$ 350,00", "0"]);

step("Passo 10: check-in");
expect("C1", await checkin(a, e1, c1), "Entrada liberada");
expect("C1 de novo", await checkin(a, e1, c1), "Ingresso já utilizado");
expect("C2 recusado", await checkin(a, e1, t2.body.code), "Ingresso não confirmado");
expect("ZZZZZZZZ", await checkin(a, e1, "ZZZZZZZZ"), "Ingresso inválido para este evento");
expect("Check-ins 1", (await dashboard(a, e1))[2], "1");

step("Passo 11: isolamento");
expect("lista de B sem E1", (await b.request("/organizador")).body.includes(e1.name), false);
const seedParticipant = await new Browser().login("participante@catraca.test");
for (const [who, browser] of [
  ["B", b],
  ["participante", seedParticipant],
  ["deslogado", new Browser()],
]) {
  const { status, body } = await browser.request(e1.url);
  expect(
    `${who} não vê E1`,
    [status !== 200, body.includes(e1.name), body.includes(c1)],
    [true, false, false],
  );
}
const e2 = await createEvent(b, eventForm("E2", 1, "20,00"));
const t7 = await buy(e2.id, "0001");
await waitFor(() => ticketStatus(t7.body.ticketId), "confirmed", 5_000);
expect("C3 em E1", await checkin(a, e1, t7.body.code), "Ingresso inválido para este evento");

step("Passos 12 e 13: cancelamento de E3");
const e3 = await createEvent(a, eventForm("E3", 5, "50,00"));
const t5Start = Date.now();
const t5 = (await buy(e3.id, "0003")).body;
const t6 = (await buy(e3.id, "0001")).body;
expect(
  "T6 confirmed",
  await waitFor(() => ticketStatus(t6.ticketId), "confirmed", 5_000),
  "confirmed",
);
expect(
  "cancelado antes de 30 s",
  [(await a.request(`${e3.url}/cancelar`, {})).status, since(t5Start) < 30_000],
  [303, true],
);
expect(
  "fora da vitrine e da API",
  [(await visitor.request("/")).body.includes(e3.name), await listed(e3.id)],
  [false, undefined],
);
const late = await buy(e3.id, "0001");
expect("compra responde 404", [late.status, late.body], [404, { error: "event_not_available" }]);
expect(
  "T6 refunded",
  await waitFor(() => ticketStatus(t6.ticketId), "refunded", 10_000),
  "refunded",
);
expect(
  "T5 cancelled",
  await waitFor(() => ticketStatus(t5.ticketId), "cancelled", 10_000),
  "cancelled",
);
expect("edição recusada", (await a.request(e3.url, eventForm("E3 mudado", 9, "1"))).status, 409);
expect("republicação recusada", (await a.request(`${e3.url}/publicar`, {})).status, 409);

step("Passo 15: rajadas de 30 em lotação 5");
for (const name of ["E4", "E5"]) {
  const event = await createEvent(a, eventForm(name, 5, "10,00"));
  const codes = (
    await Promise.all(
      Array.from({ length: 30 }, (_, i) => buy(event.id, "0001", `carga${i}@example.com`)),
    )
  ).map((r) => r.status);
  expect(
    `${name}: 5 × 202 e 25 × 409`,
    [202, 409].map((code) => codes.filter((c) => c === code).length),
    [5, 25],
  );
  const confirmed = await waitFor(async () => (await dashboard(a, event))[0], "5", 10_000);
  expect(`${name}: painel`, [confirmed, (await dashboard(a, event))[3]], ["5", "0"]);
}

step("Passo 16: erros da API");
for (const key of ["", "errada"]) {
  const routes = [
    ["/events"],
    [`/events/${e1.id}/purchases`, { cardNumber: "123" }],
    ["/tickets/tkt_x"],
  ];
  for (const [path, body] of routes) {
    const response = await api(path, body, key);
    expect(
      `401 em ${path.split("/")[1]}`,
      [response.status, response.body],
      [401, { error: "unauthorized" }],
    );
  }
}
const invalid = await api(`/events/${e1.id}/purchases`, {
  buyerEmail: "x@example.com",
  cardNumber: "123",
});
expect("422", [invalid.status, invalid.body], [422, { error: "invalid_request" }]);
const missing = await api("/tickets/tkt_naoexiste");
expect("404", [missing.status, missing.body], [404, { error: "ticket_not_found" }]);

step("Passo 14: resposta tardia do gateway não muda nada (espera 45 s da compra)");
await sleep(45_000 - since(t5Start));
expect(
  "T5 e T6",
  [await ticketStatus(t5.ticketId), await ticketStatus(t6.ticketId)],
  ["cancelled", "refunded"],
);
expect("C6 em E3", await checkin(a, e3, t6.code), "Evento cancelado");
expect("painel de E3", await dashboard(a, e3), ["0", "0", "0", "0", "R$ 0,00", "1"]);

console.log(
  failures === 0
    ? "\nFluxo do avaliador: tudo passou"
    : `\nFluxo do avaliador: ${failures} falha(s)`,
);
process.exit(failures === 0 ? 0 : 1);
