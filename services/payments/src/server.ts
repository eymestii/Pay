import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { loadConfig } from './config';
import { openDb } from './db';
import { verifyInternal } from './security';
import { buildProviders } from './providers';
import { enqueue, startOutboxWorker } from './events';
import type { WebhookResult } from './providers/types';

const cfg = loadConfig();
const db = openDb(cfg.DB_PATH);
const providers = buildProviders(cfg);
const app = Fastify({ logger: true });

// Guardamos el body crudo: las firmas se verifican sobre el texto exacto.
app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
  (req as any).rawBody = body;
  try {
    done(null, body ? JSON.parse(body as string) : {});
  } catch (err) {
    done(err as Error, undefined);
  }
});

app.get('/health', async () => ({ ok: true }));

const createSchema = z.object({
  plan: z.string().min(1),
  method: z.string().min(1),
});

app.post('/payments/create', async (req, reply) => {
  const raw = (req as any).rawBody as string;
  const auth = verifyInternal(cfg.INTERNAL_SECRET, req.headers, raw);
  if (!auth) return reply.code(401).send({ error: 'unauthorized' });

  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: 'invalid body' });

  const plan = db
    .prepare('SELECT id, days, price, currency FROM plans WHERE id = ? AND active = 1')
    .get(parsed.data.plan) as any;
  if (!plan) return reply.code(404).send({ error: 'unknown plan' });

  const provider = providers.get(parsed.data.method);
  if (!provider) return reply.code(400).send({ error: 'unknown method' });

  const paymentId = `pay_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

  let result;
  try {
    result = await provider.create({ paymentId, userId: auth.userId, plan });
  } catch (err) {
    req.log.error(err);
    return reply.code(502).send({ error: 'provider error' });
  }

  db.prepare(
    `INSERT INTO payments
       (id, user_id, plan_id, provider, provider_payment_id, amount, currency, status, checkout_data)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(
    paymentId,
    auth.userId,
    plan.id,
    provider.name,
    result.providerPaymentId,
    plan.price,
    plan.currency,
    JSON.stringify(result.checkout),
  );

  return { paymentId, status: 'pending', action: result.checkout };
});

for (const name of ['mercadopago', 'usdt', 'fake']) {
  app.post(`/payments/webhooks/${name}`, async (req, reply) => {
    const provider = providers.get(name);
    if (!provider) return reply.code(404).send();

    const raw = (req as any).rawBody as string;
    let result: WebhookResult;
    try {
      result = await provider.verifyWebhook({ headers: req.headers, body: raw });
    } catch (err) {
      req.log.warn({ err }, 'webhook rechazado');
      return reply.code(401).send({ error: 'invalid webhook' });
    }

    if (!result.providerPaymentId) return reply.code(200).send({ ok: true, ignored: true });

    applyPaymentStatus(provider.name, result);
    return { ok: true };
  });
}

function applyPaymentStatus(providerName: string, e: WebhookResult): void {
  db.exec('BEGIN');
  try {
    applyInner(providerName, e);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function applyInner(providerName: string, e: WebhookResult): void {
  const row = (
    e.externalRef
      ? db
          .prepare('SELECT * FROM payments WHERE id = ? AND provider = ?')
          .get(e.externalRef, providerName)
      : db
          .prepare('SELECT * FROM payments WHERE provider_payment_id = ? AND provider = ?')
          .get(e.providerPaymentId, providerName)
  ) as any;

  if (!row) return;

  if (e.status === 'paid') {
    const r = db
      .prepare(
        `UPDATE payments
           SET status = 'paid', paid_at = datetime('now'), provider_payment_id = ?
         WHERE id = ? AND status != 'paid'`,
      )
      .run(e.providerPaymentId, row.id);

    if (Number(r.changes) === 1) {
      enqueue(db, 'payment.paid', {
        paymentId: row.id,
        userId: row.user_id,
        planId: row.plan_id,
        provider: providerName,
        amount: row.amount,
        currency: row.currency,
        providerPaymentId: e.providerPaymentId,
        paidAt: new Date().toISOString(),
      });
    }
    return;
  }

  if (e.status === 'refunded') {
    const r = db
      .prepare(`UPDATE payments SET status = 'refunded' WHERE id = ? AND status != 'refunded'`)
      .run(row.id);

    if (Number(r.changes) === 1) {
      enqueue(db, 'payment.refunded', {
        paymentId: row.id,
        userId: row.user_id,
        planId: row.plan_id,
        provider: providerName,
        providerPaymentId: e.providerPaymentId,
      });
    }
    return;
  }

  db.prepare('UPDATE payments SET status = ? WHERE id = ?').run(e.status, row.id);
}

startOutboxWorker(db, cfg);

app.listen({ port: cfg.PORT, host: '0.0.0.0' }).then(() => {
  app.log.info(`payments service en :${cfg.PORT}`);
});
