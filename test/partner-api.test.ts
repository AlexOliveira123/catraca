import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  APPROVED,
  Browser,
  createEventAs,
  createTestContext,
  EVENT_FORM,
  ORGANIZER_A,
  PARTNER_KEY,
  type TestContext,
} from "./support.js";

const PURCHASE = { buyerEmail: "ana@example.com", cardNumber: APPROVED };
const JSON_TYPE = { "content-type": "application/json" };

describe("API de parceiros (F04)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  before(async () => {
    ctx = await createTestContext();
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
  });
  after(() => ctx.close());

  const call = (
    method: "GET" | "POST",
    path: string,
    payload?: string | object,
    headers: Record<string, string> = { "x-api-key": PARTNER_KEY },
  ) => ctx.app.inject({ method, url: `/api/partner${path}`, headers, ...(payload && { payload }) });

  const listed = async (id: string) =>
    (await call("GET", "/events")).json().find((event: { id: string }) => event.id === id);

  it("sem chave ou com chave errada, 401 antes de qualquer verificação (C-F04-1)", async () => {
    const wrongKeys: Array<Record<string, string>> = [
      {},
      { "x-api-key": "" },
      { "x-api-key": "errada" },
      { "x-api-key": `${PARTNER_KEY}x` },
      { origin: "http://outro.example" },
    ];
    const missing = "/events/evt_naoexiste/purchases";
    for (const headers of wrongKeys) {
      const responses = [
        await call("GET", "/events", undefined, headers),
        await call("GET", "/tickets/tkt_naoexiste", undefined, headers),
        await call("POST", missing, PURCHASE, headers),
        await call("POST", missing, "{quebrado", { ...headers, ...JSON_TYPE }),
        await call("POST", missing, "x", { ...headers, "content-type": "application/xml" }),
        await call("GET", "/rota-inexistente", undefined, headers),
      ];
      for (const response of responses) {
        assert.equal(response.statusCode, 401);
        assert.deepEqual(response.json(), { error: "unauthorized" });
      }
    }
  });

  it("rota desconhecida com chave válida responde 404 em JSON", async () => {
    const response = await call("GET", "/nada");
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { error: "not_found" });
    assert.equal(response.headers["cache-control"], "no-store");
  });

  it("lista só evento à venda, com os campos do contrato (C-F04-2, C-F04-3)", async () => {
    const id = await createEventAs(organizer, { price: "99,90" }, false);
    assert.equal(await listed(id), undefined);
    await organizer.post(`/organizador/eventos/${id}/publicar`);
    assert.equal((await call("GET", "/events")).statusCode, 200);
    assert.deepEqual(await listed(id), {
      id,
      name: EVENT_FORM.name,
      startsAt: `${EVENT_FORM.startsAt}:00-03:00`,
      priceCents: 9_990,
      availableSeats: 2,
    });
  });
});
