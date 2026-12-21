import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { parseEventForm } from "../src/events/event.js";
import { formatBrl, parseBrl, parseInputDate, toIsoLocal } from "../src/format.js";
import {
  Browser,
  createEventAs,
  createTestContext,
  EVENT_FORM,
  inDays,
  ORGANIZER_A,
  ORGANIZER_B,
  PARTICIPANT,
  type TestContext,
} from "./support.js";

describe("regras do evento (R01)", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const valid = { ...EVENT_FORM, startsAt: "2026-07-01T21:00" };

  it("aceita um evento válido", () => {
    const parsed = parseEventForm(valid, now);
    assert.ok(parsed.ok);
    assert.equal(parsed.input.priceCents, 10_000);
    assert.equal(toIsoLocal(parsed.input.startsAt), "2026-07-01T21:00:00-03:00");
  });

  it("rejeita cada campo inválido", () => {
    const invalid = [
      { name: "" },
      { venue: "" },
      { startsAt: "" },
      { startsAt: "2026-06-01T09:00" }, // exatamente agora em UTC-03:00
      { startsAt: "2027-02-30T10:00" },
      { capacity: "0" },
      { capacity: "-1" },
      { capacity: "1.5" },
      { capacity: "" },
      { price: "0" },
      { price: "0,00" },
      { price: "-5" },
      { price: "dez" },
    ];
    for (const change of invalid) {
      const parsed = parseEventForm({ ...valid, ...change }, now);
      assert.equal(parsed.ok, false, JSON.stringify(change));
    }
  });

  it("converte reais e centavos sem ponto flutuante", () => {
    const cases: Array<[string, number]> = [
      ["100", 10_000],
      ["100,5", 10_050],
      ["100.00", 10_000],
      ["1.234,56", 123_456],
      ["1.234", 123_400],
      ["R$ 19,99", 1_999],
    ];
    for (const [text, cents] of cases) assert.equal(parseBrl(text), cents, text);
    for (const text of ["", "1,234", "1.23.4", "1e3"]) assert.equal(parseBrl(text), null, text);
    assert.equal(formatBrl(123_456), "R$ 1.234,56");
    assert.equal(formatBrl(100_000_000), "R$ 1.000.000,00");
    assert.equal(formatBrl(0), "R$ 0,00");
  });

  it("não ajusta data inexistente", () => {
    assert.equal(parseInputDate("2027-02-30T10:00"), null);
    assert.equal(parseInputDate("2027-02-28T25:00"), null);
  });
});

describe("eventos (F02)", () => {
  let ctx: TestContext;
  let a: Browser;
  let b: Browser;
  before(async () => {
    ctx = await createTestContext();
    a = await new Browser(ctx.app).login(ORGANIZER_A);
    b = await new Browser(ctx.app).login(ORGANIZER_B);
  });
  after(() => ctx.close());

  it("nasce rascunho fora da vitrine e aparece ao publicar (AC-F02-2, AC-F02-4)", async () => {
    const visitor = new Browser(ctx.app);
    const id = await createEventAs(a, { name: "Show Alfa" }, false);
    assert.match((await a.get(`/organizador/eventos/${id}`)).body, /Rascunho/);
    assert.doesNotMatch((await visitor.get("/")).body, /Show Alfa/);
    assert.equal((await visitor.get(`/eventos/${id}`)).statusCode, 404);
    await a.post(`/organizador/eventos/${id}/publicar`);
    assert.match((await visitor.get("/")).body, /Show Alfa/);
    assert.equal((await a.post(`/organizador/eventos/${id}/publicar`)).statusCode, 409);
  });

  it("rejeita data passada ao criar e ao editar, sem gravar (AC-F02-1)", async () => {
    const past = { ...EVENT_FORM, name: "Ontem", startsAt: inDays(-1) };
    assert.equal((await a.post("/organizador/eventos/novo", past)).statusCode, 422);
    assert.doesNotMatch((await a.get("/organizador")).body, /Ontem/);
    const id = await createEventAs(a, { name: "Firme" });
    assert.equal((await a.post(`/organizador/eventos/${id}`, past)).statusCode, 422);
    assert.match((await a.get("/organizador")).body, /Firme/);
  });

  it("edita e reflete na vitrine", async () => {
    const id = await createEventAs(a, { name: "Antes" });
    const form = { ...EVENT_FORM, name: "Depois", price: "150,00", capacity: "7" };
    assert.equal((await a.post(`/organizador/eventos/${id}`, form)).statusCode, 303);
    const body = (await new Browser(ctx.app).get(`/eventos/${id}`)).body;
    assert.match(body, /Depois/);
    assert.match(body, /R\$ 150,00/);
    assert.match(body, /Vagas disponíveis: 7/);
  });

  it("isola organizadores e bloqueia os demais papéis (AC-F02-5, CX-F01-F02)", async () => {
    const id = await createEventAs(a, { name: "Segredo de A" });
    const url = `/organizador/eventos/${id}`;
    assert.doesNotMatch((await b.get("/organizador")).body, /Segredo de A/);
    const attempts = [
      await b.get(url),
      await b.post(url, { ...EVENT_FORM, name: "Tomado" }),
      await b.post(`${url}/publicar`),
    ];
    for (const response of attempts) {
      assert.equal(response.statusCode, 404);
      assert.doesNotMatch(response.body, /Segredo de A/);
    }
    const participant = await new Browser(ctx.app).login(PARTICIPANT);
    assert.equal((await participant.get(url)).statusCode, 403);
    assert.equal((await new Browser(ctx.app).get(url)).statusCode, 303);
    assert.match((await a.get(url)).body, /Segredo de A/);
  });

  it("escapa texto do organizador e trata id malformado como inexistente", async () => {
    const id = await createEventAs(a, { name: "<script>alert(1)</script>" });
    const body = (await new Browser(ctx.app).get(`/eventos/${id}`)).body;
    assert.doesNotMatch(body, /<script>/);
    assert.equal((await a.get("/organizador/eventos/evt_%00")).statusCode, 404);
    assert.equal((await a.get("/eventos/%00")).statusCode, 404);
  });
});
