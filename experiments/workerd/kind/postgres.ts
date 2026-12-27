import * as PgClient from "@effect/sql-pg/PgClient";
import { Redacted } from "effect";
import { makeHandler } from "../worker";

// Scope sockets to the request: workerd cannot share a live socket between events.
export default {
  async fetch(request: Request, env: { PAGE: string; PG: { connectionString: string } }) {
    const web = makeHandler(env.PAGE, PgClient.layer({ url: Redacted.make(env.PG.connectionString) }));
    try {
      return await web.handler(request);
    } finally {
      await web.dispose();
    }
  },
};
