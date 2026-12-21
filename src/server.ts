import { seed } from "./accounts/seed.js";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createPool, migrate } from "./db.js";
import { startGatewayWorker } from "./gateway/worker.js";

const config = loadConfig();
const pool = createPool(config.databaseUrl);

await migrate(pool);
await seed(pool);

const app = await buildApp({ pool, config, logger: true });
const stopWorker = startGatewayWorker(pool);
await app.listen({ port: config.port, host: "0.0.0.0" });
console.log(`Catraca no ar na porta ${config.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    await stopWorker();
    await pool.end();
    process.exit(0);
  });
}
