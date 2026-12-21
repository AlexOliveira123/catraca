import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { APPROVED, createTestContext, PARTNER_KEY, type TestContext } from "./support.js";

const PURCHASE = { buyerEmail: "ana@example.com", cardNumber: APPROVED };
const JSON_TYPE = { "content-type": "application/json" };

describe("API de parceiros (F04)", () => {
  let ctx: TestContext;
  before(async () => {
    ctx = await createTestContext();
  });
  after(() => ctx.close());

  const call = (
    method: "GET" | "POST",
    path: string,
    payload?: string | object,
    headers: Record<string, string> = { "x-api-key": PARTNER_KEY },
  ) => ctx.app.inject({ method, url: `/api/partner${path}`, headers, ...(payload && { payload }) });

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
});
