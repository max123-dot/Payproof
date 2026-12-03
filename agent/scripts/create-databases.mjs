/**
 * Creates the development and test databases if they do not exist.
 * Uses the `pg` driver from the server workspace (the embedded PostgreSQL
 * distribution does not ship createdb/psql).
 */
import { execFileSync } from "node:child_process";

const databases = [
  { name: "payproof", url: "postgresql://payproof@127.0.0.1:55432/payproof" },
  { name: "payproof_test", url: "postgresql://payproof@127.0.0.1:55432/payproof_test" },
];

const script = `
const { Client } = require("pg");
const dbs = ${JSON.stringify(databases)};
(async () => {
  for (const db of dbs) {
    const adminUrl = db.url.replace(/\\/[^/]+$/, "/postgres");
    const client = new Client({ connectionString: adminUrl });
    await client.connect();
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [db.name]);
    if (exists.rowCount === 0) {
      await client.query('CREATE DATABASE "' + db.name + '"');
      console.log("Created database " + db.name);
    } else {
      console.log("Database " + db.name + " already exists");
    }
    await client.end();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
`;

execFileSync("node", ["-e", script], {
  cwd: new URL("../server", import.meta.url).pathname,
  stdio: "inherit",
});
