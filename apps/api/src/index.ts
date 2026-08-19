import "dotenv/config";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createGeminiAI, createGeminiModel } from "@pencipta/ai";
import { createAuth } from "@pencipta/auth";
import { loadConfig } from "@pencipta/config";
import { createDb } from "@pencipta/db";
import {
  createNoopEmail,
  createResendEmail,
  createRestEmail,
  DEFAULT_EMAIL_FROM,
} from "@pencipta/email";
import { createStorageFromEnv } from "@pencipta/storage";

import { createApp } from "./app";
import { createAppFeatureFlagProvider } from "./lib/feature-flags";

const config = loadConfig();

const db = createDb(config.DATABASE_URL, {
  authToken: config.DATABASE_AUTH_TOKEN,
});
const auth = createAuth({
  db,
  GOOGLE_CLIENT_ID: config.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: config.GOOGLE_CLIENT_SECRET,
  BETTER_AUTH_URL: config.BETTER_AUTH_URL ?? config.APP_URL,
  BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET,
});
const ai = createGeminiAI(config.GEMINI_API_KEY ?? "");
const assistantModel = createGeminiModel(config.GEMINI_API_KEY ?? "");

const email = config.RESEND_API_KEY
  ? createResendEmail({ apiKey: config.RESEND_API_KEY })
  : config.CF_EMAIL_ACCOUNT_ID && config.CF_EMAIL_API_TOKEN
    ? createRestEmail({
        accountId: config.CF_EMAIL_ACCOUNT_ID,
        apiToken: config.CF_EMAIL_API_TOKEN,
      })
    : createNoopEmail();

const allowedOrigins = config.ALLOWED_ORIGINS
  ? config.ALLOWED_ORIGINS.split(",")
      .map((o) => o.trim())
      .filter(Boolean)
  : [config.APP_URL];

const adminEmails = (config.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean);

// Development defaults to a persistent local FlyDrive filesystem disk, so the
// upload flow works without Docker or credentials. Production remains
// explicitly configurable and may leave storage disabled.
const storage = createStorageFromEnv(config);
const featureFlags = createAppFeatureFlagProvider({
  kind: config.FEATURE_FLAG_PROVIDER,
  db,
  aiAssistant: config.FEATURE_AI_ASSISTANT,
});

const app = createApp({
  db,
  auth,
  ai,
  assistantModel,
  email,
  emailFrom: config.EMAIL_FROM ?? DEFAULT_EMAIL_FROM,
  allowedOrigins,
  adminEmails,
  storage,
  featureFlags,
  gitSha: process.env.GIT_SHA,
});

// In single-container mode (SERVE_STATIC=true or unset) the Node server also
// serves the frontend bundles. In 3-tier EC2 mode set SERVE_STATIC=false so
// only the API runs here and a dedicated nginx VM handles static assets.
const serveStatics = process.env.SERVE_STATIC !== "false";
if (serveStatics) {
  app.use(
    "/app/*",
    serveStatic({
      root: "./public/spa",
      rewriteRequestPath: (p) => p.replace(/^\/app/, ""),
    }),
  );
  app.get("/app/*", serveStatic({ path: "./public/spa/index.html" }));
  app.use("/*", serveStatic({ root: "./public/landing" }));
}

serve({ fetch: app.fetch, port: config.PORT }, () => {
  console.log(`🚀 Server ready at http://localhost:${config.PORT}`);
});

export default app;
