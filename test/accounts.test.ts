import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { localPath } from "../src/accounts/routes.js";
import { SEED_USERS, seed } from "../src/accounts/seed.js";
import { migrate } from "../src/db.js";
import { html } from "../src/http/html.js";
import {
  Browser,
  createTestContext,
  ORGANIZER_A,
  PARTICIPANT,
  type TestContext,
} from "./support.js";

describe("contas e acesso (F01)", () => {
  let ctx: TestContext;
  before(async () => {
    ctx = await createTestContext();
  });
  after(() => ctx.close());

  const countUsers = async () =>
    Number((await ctx.pool.query("SELECT count(*) FROM users")).rows[0].count);

  it("cadastra, sai e entra de novo (AC-F01-4)", async () => {
    const browser = new Browser(ctx.app);
    const account = { name: "Ana", email: "Ana@Example.com", password: "segredo-123" };
    assert.equal((await browser.post("/cadastro", account)).statusCode, 303);
    assert.match((await browser.get("/entrar")).body, /<span>Ana<\/span>/);
    await browser.post("/sair");
    assert.match((await browser.get("/entrar")).body, /Criar conta/);
    await browser.login("ana@example.com", account.password);
    assert.match((await browser.get("/entrar")).body, /Sair/);
  });

  it("rejeita cadastro inválido ou repetido sem criar conta", async () => {
    const before = await countUsers();
    const valid = { name: "Bia", email: "bia@example.com", password: "segredo-123" };
    const invalid = [
      { ...valid, name: " " },
      { ...valid, email: "bia" },
      { ...valid, email: "bia@example" },
      { ...valid, password: "curta" },
      { ...valid, email: PARTICIPANT },
      { ...valid, email: "bia\u0000@example.com" },
    ];
    for (const form of invalid) {
      const response = await new Browser(ctx.app).post("/cadastro", form);
      assert.equal(response.statusCode, 422, JSON.stringify(form));
      assert.match(response.body, /role="alert"/);
    }
    assert.equal(await countUsers(), before);
  });

  it("cadastro nunca cria organizador (AC-F01-5)", async () => {
    const browser = new Browser(ctx.app);
    const form = { name: "Zé", email: "ze@example.com", password: "segredo-123" };
    await browser.post("/cadastro", { ...form, role: "organizer" });
    assert.equal((await browser.get("/organizador")).statusCode, 403);
  });

  it("protege tudo sob /organizador (AC-F01-6)", async () => {
    const visitor = new Browser(ctx.app);
    const participant = await new Browser(ctx.app).login(PARTICIPANT);
    for (const url of ["/organizador", "/organizador/eventos/evt_x", "/organizador/nada"]) {
      const response = await visitor.get(url);
      assert.equal(response.statusCode, 303, url);
      assert.match(String(response.headers.location), /^\/entrar/);
      assert.equal((await participant.get(url)).statusCode, 403, url);
      assert.equal((await participant.post(url)).statusCode, 403, url);
    }
    const organizer = await new Browser(ctx.app).login(ORGANIZER_A);
    assert.equal((await organizer.get("/organizador")).statusCode, 200);
    assert.equal((await organizer.get("/organizador/nada")).statusCode, 404);
  });

  it("recusa senha errada e POST de outra origem", async () => {
    const browser = new Browser(ctx.app);
    const wrong = await browser.post("/entrar", { email: ORGANIZER_A, password: "errada" });
    assert.equal(wrong.statusCode, 401);
    const foreign = await browser.post("/sair", {}, { origin: "http://outro.example" });
    assert.equal(foreign.statusCode, 403);
  });

  it("migração e seed rodam de novo sem erro nem duplicata (AC-F01-2)", async () => {
    const before = await countUsers();
    await migrate(ctx.pool);
    await seed(ctx.pool);
    assert.equal(await countUsers(), before);
    for (const user of SEED_USERS) await new Browser(ctx.app).login(user.email);
  });

  it("next só aceita caminho local", () => {
    assert.equal(localPath("/eventos/evt_1"), "/eventos/evt_1");
    for (const bad of ["", "//evil.com", "/\\evil.com", "http://evil.com", "/a\r\nb"]) {
      assert.equal(localPath(bad), null, bad);
    }
  });

  it("html escapa o que interpola", () => {
    assert.equal(
      html`<b title="${'"'}">${"<script>"}</b>`.value,
      '<b title="&quot;">&lt;script&gt;</b>',
    );
  });
});
