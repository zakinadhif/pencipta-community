import { z } from "zod";

/**
 * Parses an environment-variable boolean. Plain `z.coerce.boolean()` is a
 * footgun here: `Boolean("false") === true`. We treat only the canonical
 * truthy spellings as `true`.
 */
const envBool = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return defaultValue;
      return ["1", "true", "yes", "on"].includes(v.toLowerCase());
    });

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
  PORT: z.coerce.number().int().positive().default(8080),

  /** Public base URL the app is served from (used for auth callbacks, links). */
  APP_URL: z.string().url(),

  // --- Database (libSQL / SQLite) ---
  /**
   * A libSQL URL: `file:./local.db` for an on-disk SQLite file, `:memory:` for
   * tests, `libsql://…` for a remote Turso database. Not validated with
   * `.url()`: `:memory:` is not a URL, and a relative `file:` path is easy to
   * write in a form `new URL()` rejects.
   */
  DATABASE_URL: z.string().min(1),
  /** Turso auth token. Only needed when DATABASE_URL is a remote `libsql://`. */
  DATABASE_AUTH_TOKEN: z.string().optional(),

  // --- Storage (FlyDrive: local filesystem, S3-compatible, or GCS) ---
  // When omitted, development uses a local filesystem disk and production
  // disables storage. Existing production STORAGE_* configs still infer S3.
  STORAGE_DRIVER: z.enum(["disabled", "fs", "s3", "gcs"]).optional(),
  STORAGE_LOCAL_ROOT: z.string().optional(),
  STORAGE_ENDPOINT: z.string().url().optional(), // omit for AWS S3
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_ACCESS_KEY: z.string().optional(),
  STORAGE_SECRET_KEY: z.string().optional(),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_FORCE_PATH_STYLE: envBool(false), // true for MinIO
  STORAGE_GCS_PROJECT_ID: z.string().optional(),
  STORAGE_GCS_KEY_FILENAME: z.string().optional(),

  // --- Auth (Better Auth) ---
  BETTER_AUTH_SECRET: z.string().min(32),
  /** Defaults to APP_URL when unset. */
  BETTER_AUTH_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  /** Comma-separated CORS allowlist. Defaults to APP_URL when unset. */
  ALLOWED_ORIGINS: z.string().optional(),

  /**
   * Comma-separated allowlist of team emails who may feature karya (DECISION-A,
   * Sprint 3). The entire authority model for curation — no RBAC, no role
   * column. Editing it requires a redeploy/secret update.
   */
  ADMIN_EMAILS: z.string().optional(),

  /** Anthropic API key — only used if index.ts is switched to createAnthropicAI. */
  ANTHROPIC_API_KEY: z.string().optional(),

  /** Google Gemini API key — used by the Node/Docker entrypoint (createGeminiAI). */
  GEMINI_API_KEY: z.string().optional(),

  // --- Email (Node.js / non-CF runtimes) ---
  // In the Workers runtime the [[send_email]] binding is used; these are not needed there.
  /** Resend API key — preferred for Node.js / Docker deployments. */
  RESEND_API_KEY: z.string().optional(),
  /**
   * Sender address for outgoing email, e.g.
   * `Pencipta Community <noreply@yourdomain.com>`. Its domain must be verified
   * with the active email provider. Defaults to DEFAULT_EMAIL_FROM when unset.
   */
  EMAIL_FROM: z.string().optional(),
  /** Cloudflare Email REST API fallback (alternative to Resend). */
  CF_EMAIL_ACCOUNT_ID: z.string().optional(),
  CF_EMAIL_API_TOKEN: z.string().optional(),

  /** Workers AI model override — only used by the Cloudflare Workers entrypoint (worker.ts). */
  AI_WORKERS_MODEL: z.string().optional(),

  // --- Product feature flags ---
  FEATURE_FLAG_PROVIDER: z.enum(["env", "database"]).default("env"),
  FEATURE_AI_ASSISTANT: envBool(false),
});

export type Config = z.infer<typeof schema>;

/**
 * Drops keys whose value is the empty string, so a blank line in a `.env`
 * (`BETTER_AUTH_URL=`) reads as *unset* rather than as an empty value.
 *
 * Without this, every optional var with a shape — `.url()` here — rejects "" and
 * the app refuses to boot on a config that is, semantically, simply not set.
 * Blank-not-absent is the norm, not the exception: `.env.example` ships optional
 * vars as blank lines, `--env-file` forwards them verbatim, and secret managers
 * commonly inject "" for an unset secret.
 *
 * Vars with defaults fall back to the default, and required vars still fail —
 * with "Required" rather than a misleading shape error.
 */
function withoutEmptyValues(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ""));
}

let cached: Config | undefined;

/**
 * Parse and validate `process.env` once. Throws a readable error and exits on
 * invalid/missing vars (fail fast at startup).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (cached) return cached;
  const result = schema.safeParse(withoutEmptyValues(env));
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = result.data;
  return cached;
}

export type StorageConfig =
  | { driver: "disabled" }
  | { driver: "fs"; root?: string }
  | {
      driver: "s3";
      endpoint?: string;
      region: string;
      accessKey: string;
      secretKey: string;
      bucket: string;
      forcePathStyle: boolean;
    }
  | {
      driver: "gcs";
      bucket: string;
      projectId?: string;
      keyFilename?: string;
    };

/**
 * Resolves the runtime storage driver and validates its required variables.
 * Legacy configs with STORAGE_BUCKET and no explicit driver remain S3.
 */
export function loadStorageConfig(
  config: Config = loadConfig(),
): StorageConfig {
  const driver =
    config.STORAGE_DRIVER ??
    (config.STORAGE_BUCKET
      ? "s3"
      : config.NODE_ENV === "development"
        ? "fs"
        : "disabled");

  if (driver === "disabled") return { driver };
  if (driver === "fs") {
    return { driver, root: config.STORAGE_LOCAL_ROOT };
  }
  if (driver === "gcs") {
    if (!config.STORAGE_BUCKET) {
      throw new Error("GCS storage is not configured. Missing: STORAGE_BUCKET");
    }
    return {
      driver,
      bucket: config.STORAGE_BUCKET,
      projectId: config.STORAGE_GCS_PROJECT_ID,
      keyFilename: config.STORAGE_GCS_KEY_FILENAME,
    };
  }

  const missing = (
    ["STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY", "STORAGE_BUCKET"] as const
  ).filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new Error(
      `S3 storage is not configured. Missing: ${missing.join(", ")}`,
    );
  }

  return {
    driver,
    endpoint: config.STORAGE_ENDPOINT,
    region: config.STORAGE_REGION,
    accessKey: config.STORAGE_ACCESS_KEY as string,
    secretKey: config.STORAGE_SECRET_KEY as string,
    bucket: config.STORAGE_BUCKET as string,
    forcePathStyle: config.STORAGE_FORCE_PATH_STYLE,
  };
}
