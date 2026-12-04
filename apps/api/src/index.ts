import { serve } from "@hono/node-server";
import { app } from "./app";
import { env } from "./env";
import { createLlmProvider } from "./lib/llm";
import { getStripe } from "./lib/stripe";

const llm = createLlmProvider(env);
serve({ fetch: app.fetch, port: env.API_PORT }, (info) => {
  console.log(`[ledgerly-api] listening on http://localhost:${info.port}`);
  console.log(
    `[ledgerly-api] stripe=${getStripe() ? "configured" : "not configured"} slack=${env.SLACK_WEBHOOK_URL ? "configured" : "no-op"} llm=${llm.kind}`,
  );
});
