import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(3000),
  DB_PATH: z.string().default('./data/payments.db'),
  PUBLIC_BASE_URL: z.string().url(),
  INTERNAL_SECRET: z.string().min(16),
  EVENTS_URL: z.string().url(),
  EVENTS_SECRET: z.string().min(16),
  MP_ACCESS_TOKEN: z.string().optional(),
  MP_WEBHOOK_SECRET: z.string().optional(),
  USDT_API_KEY: z.string().optional(),
  USDT_IPN_SECRET: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(): Config {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Env inválido:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}
