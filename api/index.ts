/**
 * Vercel serverless entrypoint.
 *
 * Vercel invokes the default export for every request routed here. The Express
 * app is created once per warm lambda and reused, which keeps the demo fast and
 * consistent within an instance. `src/server.ts` stays the local
 * `node dist/server.js` entrypoint and is never imported by this file.
 *
 * Serverless instances have a read-only filesystem (apart from /tmp), so
 * `vercel.json` pins `STORE_BACKEND=memory` and seeds the demo dataset on cold
 * start. The durable `FileStore` remains the right choice for a long-running
 * process.
 */
import { createApp, type AppContext } from "../src/app.js";

let context: Promise<AppContext> | undefined;

export default async function handler(
  req: unknown,
  res: unknown
): Promise<void> {
  context ??= createApp();
  const { app } = await context;
  // Vercel's request/response objects are Node IncomingMessage/ServerResponse
  // compatible; Express adds helpers on top of the same instances.
  app(req as never, res as never);
}
