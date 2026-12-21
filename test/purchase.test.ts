import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { simulateResponse } from "../src/gateway/simulated.js";
import { deliverDueResponses } from "../src/gateway/worker.js";
import {
  APPROVED,
  Browser,
  createEventAs,
  createTestContext,
  DECLINED,
  EVENT_FORM,
  ORGANIZER_A,
  PARTICIPANT,
  type TestContext,
} from "./support.js";

describe("gateway simulado (AC-F03-3)", () => {
  it("segue a tabela de finais de cartão, nos extremos do sorteio", () => {
    const cases: Array<[string, string, number, number]> = [
      ["0001", "approved", 2_000, 5_000],
      ["0002", "declined", 2_000, 5_000],
      ["0003", "approved", 30_000, 40_000],
      ["0004", "declined", 30_000, 40_000],
      ["4242", "declined", 2_000, 5_000],
      ["1000", "declined", 2_000, 5_000],
    ];
    for (const [ending, outcome, min, max] of cases) {
      for (const random of [0, 0.5, 0.999999]) {
        const response = simulateResponse(`400000000000${ending}`, () => random);
        assert.equal(response.outcome, outcome, ending);
        assert.ok(
          response.delayMs >= min && response.delayMs <= max,
          `${ending}: ${response.delayMs}`,
        );
      }
    }
  });
});

describe("compra na vitrine (F03)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  let buyer: Browser;
  before(async () => {
    ctx = await createTestContext();
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
    buyer = await new Browser(ctx.app).login(PARTICIPANT);
  });
  after(() => ctx.close());

  const buy = (id: string, cardNumber = APPROVED, browser = buyer) =>
    browser.post(`/eventos/${id}/comprar`, { cardNumber });
  const statuses = async (id: string) =>
    (
      await ctx.pool.query("SELECT status FROM tickets WHERE event_id = $1 ORDER BY created_at", [
        id,
      ])
    ).rows.map((row) => row.status);

  it("nasce pendente e fica confirmado com o mesmo código (AC-F03-1, AC-F03-2, AC-F03-6)", async () => {
    const id = await createEventAs(organizer, { name: "Noite Um" });
    const response = await buy(id);
    assert.equal(response.headers.location, "/meus-ingressos");
    const pending = (await buyer.get("/meus-ingressos")).body;
    assert.match(pending, /Noite Um/);
    assert.match(pending, /pendente/);
    const code = /<code>([^<]+)<\/code>/.exec(pending)?.[1];
    assert.match(code ?? "", /^[2-9A-Z]{8}$/);
    await deliverDueResponses(ctx.pool);
    const confirmed = (await buyer.get("/meus-ingressos")).body;
    assert.match(confirmed, /confirmado/);
    assert.ok(confirmed.includes(code ?? "?"));
  });

  it("pendente ocupa vaga, recusa libera, e esgotado aparece nos dois lugares (AC-F03-4)", async () => {
    const id = await createEventAs(organizer, { capacity: "1" });
    await buy(id, DECLINED);
    const soldOut = (await buyer.get(`/eventos/${id}`)).body;
    assert.match(soldOut, /Ingressos esgotados/);
    assert.doesNotMatch(soldOut, /Comprar ingresso/);
    const attempt = await buy(id);
    assert.equal(attempt.statusCode, 409);
    assert.match(attempt.body, /Ingressos esgotados/);
    await deliverDueResponses(ctx.pool);
    assert.match((await buyer.get(`/eventos/${id}`)).body, /Vagas disponíveis: 1/);
    assert.deepEqual(await statuses(id), ["declined"]);
  });

  it("rejeita cartão fora do formato sem criar ingresso", async () => {
    const id = await createEventAs(organizer);
    for (const card of ["", "123", "40000000000000011", "400000000000000a", "٤000000000000001"]) {
      assert.equal((await buy(id, card)).statusCode, 422, card);
    }
    assert.deepEqual(await statuses(id), []);
  });

  it("só vende publicado e só para participante (CX-F02-F03, CX-F01-F03)", async () => {
    const draft = await createEventAs(organizer, {}, false);
    assert.equal((await buy(draft)).statusCode, 404);
    const id = await createEventAs(organizer);
    const visitor = await buy(id, APPROVED, new Browser(ctx.app));
    assert.equal(visitor.headers.location, `/entrar?next=${encodeURIComponent(`/eventos/${id}`)}`);
    assert.equal((await buy(id, APPROVED, organizer)).statusCode, 403);
    assert.deepEqual([...(await statuses(draft)), ...(await statuses(id))], []);
  });

  it("não mostra ingresso de outra pessoa", async () => {
    const id = await createEventAs(organizer, { name: "Particular" });
    await buy(id);
    const other = new Browser(ctx.app);
    await other.post("/cadastro", {
      name: "Rui",
      email: "rui@example.com",
      password: "segredo-123",
    });
    assert.doesNotMatch((await other.get("/meus-ingressos")).body, /Particular/);
  });

  it("lotação respeita vagas ocupadas e preço novo não altera compra feita (CX-F02-F03)", async () => {
    const id = await createEventAs(organizer);
    const edit = (change: Partial<typeof EVENT_FORM>) =>
      organizer.post(`/organizador/eventos/${id}`, { ...EVENT_FORM, ...change });
    await buy(id);
    await deliverDueResponses(ctx.pool);
    await buy(id); // um confirmado, um pendente
    assert.equal((await edit({ capacity: "1" })).statusCode, 409);
    assert.equal((await edit({ capacity: "2" })).statusCode, 303);
    assert.equal((await edit({ capacity: "3", price: "150,00" })).statusCode, 303);
    await buy(id);
    const { rows } = await ctx.pool.query(
      "SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at",
      [id],
    );
    assert.deepEqual(
      rows.map((row) => row.price_cents),
      [10_000, 10_000, 15_000],
    );
  });
});
