import "dotenv/config";
import { createApp } from "./app.js";

async function main(): Promise<void> {
  const { app, config, logger } = await createApp();

  for (const warning of config.warnings) {
    logger.warn(warning);
  }

  const server = app.listen(config.port, () => {
    logger.info("LostLink AI listening", {
      port: config.port,
      environment: config.nodeEnv,
      adminProtected: true,
      vision: config.geminiApiKey ? "gemini" : "offline-heuristics"
    });
  });

  const shutdown = (signal: string): void => {
    logger.info("Shutting down", { signal });
    server.close(() => {
      logger.info("Server closed");
      process.exit(0);
    });
    // Do not hang forever on keep-alive sockets.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  // Configuration errors are intentionally fatal in production.
  process.stderr.write(
    `Failed to start LostLink AI: ${
      error instanceof Error ? error.message : "unknown error"
    }\n`
  );
  process.exit(1);
});
