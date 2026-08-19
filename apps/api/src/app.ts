import type { AIProvider } from "@pencipta/ai";
import type { createAuth } from "@pencipta/auth";
import type { createDb } from "@pencipta/db";
import type { EmailProvider } from "@pencipta/email";
import type { FeatureFlagProvider } from "@pencipta/feature-flags";
import type { StorageProvider } from "@pencipta/storage";
import type { LanguageModel } from "ai";
import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { requireFeature } from "./middleware/feature-flags";
import aiRouter from "./routes/ai";
import assistantRouter from "./routes/assistant";
import featuresRouter from "./routes/features";
import { featuredRouter, feedRouter } from "./routes/feed";
import interestsRouter from "./routes/interests";
import karyaRouter from "./routes/karya";
import membersRouter from "./routes/members";
import profileRouter from "./routes/profile";
import { statsRouter } from "./routes/stats";

export type AppVariables = {
  auth: ReturnType<typeof createAuth>;
  db: ReturnType<typeof createDb>;
  ai: AIProvider;
  assistantModel: LanguageModel;
  email: EmailProvider;
  // Sender address for outgoing email (EMAIL_FROM, with a default).
  emailFrom: string;
  // Team emails allowed to feature karya (DECISION-A) — env allowlist, not RBAC.
  adminEmails: string[];
  // Storage for uploads. The app-owned port hides FlyDrive/native R2 details.
  storage: StorageProvider | undefined;
  featureFlags: FeatureFlagProvider;
};

export type AppEnv = { Variables: AppVariables };

export interface AppServices {
  db: ReturnType<typeof createDb>;
  auth: ReturnType<typeof createAuth>;
  ai: AIProvider;
  assistantModel: LanguageModel;
  email: EmailProvider;
  emailFrom: string;
  allowedOrigins: string[];
  adminEmails: string[];
  storage?: StorageProvider;
  featureFlags: FeatureFlagProvider;
  gitSha?: string;
}

export function createApp(services: AppServices) {
  const {
    db,
    auth,
    ai,
    assistantModel,
    email,
    emailFrom,
    allowedOrigins,
    adminEmails,
    storage,
    featureFlags,
    gitSha,
  } = services;

  const app = new Hono<AppEnv>();

  const health = (c: Context) => c.json({ ok: true, version: gitSha ?? "dev" });
  app.get("/healthz", health);
  app.get("/api/healthz", health);

  app.use(
    "/api/*",
    cors({
      origin: (origin) => {
        if (!origin) return undefined;
        return allowedOrigins.includes(origin) ? origin : undefined;
      },
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      exposeHeaders: ["Content-Length", "x-vercel-ai-ui-message-stream"],
      maxAge: 600,
      credentials: true,
    }),
  );

  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    c.set("ai", ai);
    c.set("assistantModel", assistantModel);
    c.set("email", email);
    c.set("emailFrom", emailFrom);
    c.set("adminEmails", adminEmails);
    c.set("storage", storage);
    c.set("featureFlags", featureFlags);
    await next();
  });

  // Better Auth owns the Google-only sign-in flow. Its endpoints and the
  // public health/feature endpoints pass through this application middleware.
  app.use("/api/*", async (c, next) => {
    const path = c.req.path;
    if (
      path === "/api/healthz" ||
      path === "/api/features" ||
      path.startsWith("/api/auth/")
    ) {
      return next();
    }
    return next();
  });

  app.all("/api/auth/*", async (c) => auth.handler(c.req.raw));
  app.route("/api/features", featuresRouter);
  app.use("/api/ai/*", requireFeature("aiAssistant"));
  app.route("/api/ai", aiRouter);
  app.use("/api/assistant/*", requireFeature("aiAssistant"));
  app.route("/api/assistant", assistantRouter);
  app.route("/api", profileRouter);
  app.route("/api/members", membersRouter);
  app.route("/api/interests", interestsRouter);
  app.route("/api/karya", karyaRouter);
  app.route("/api/feed", feedRouter);
  app.route("/api/featured", featuredRouter);
  app.route("/api/stats", statsRouter);

  return app;
}
