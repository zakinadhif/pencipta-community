// Email provider selection for the Workers entrypoint, mirroring
// the chain in src/index.ts: an explicit Resend key wins, then the Cloudflare
// Email Service binding, then nothing.
//
// The final fallback keeps the Worker healthy while transactional email is not
// configured. No active route sends email; this provider is retained for future
// product notifications.
//
// Lives here rather than in worker.ts because tsconfig excludes that file from
// the type-check program (it needs Cloudflare globals), which also puts it out
// of reach of the test suite.

import {
  createNoopEmail,
  createResendEmail,
  createWorkersEmail,
  type EmailProvider,
  type WorkersEmailBinding,
} from "@pencipta/email";

/** The slice of the Worker `Env` that decides how mail is sent. */
export interface EmailEnv {
  RESEND_API_KEY?: string;
  EMAIL?: WorkersEmailBinding;
}

export function selectEmail(env: EmailEnv): EmailProvider {
  if (env.RESEND_API_KEY) {
    return createResendEmail({ apiKey: env.RESEND_API_KEY });
  }
  return env.EMAIL ? createWorkersEmail(env.EMAIL) : createNoopEmail();
}
