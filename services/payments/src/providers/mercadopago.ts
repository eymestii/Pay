import { createHmac } from 'node:crypto';
import type { Config } from '../config';
import { safeEqual } from '../security';
import type {
  CreateInput,
  CreateResult,
  PaymentProvider,
  PaymentStatus,
  WebhookInput,
  WebhookResult,
} from './types';

const API = 'https://api.mercadopago.com';

const STATUS: Record<string, PaymentStatus> = {
  approved: 'paid',
  pending: 'pending',
  in_process: 'pending',
  authorized: 'pending',
  rejected: 'failed',
  cancelled: 'failed',
  refunded: 'refunded',
  charged_back: 'refunded',
};

export function makeMercadoPago(cfg: Config): PaymentProvider {
  return {
    name: 'mercadopago',

    async create({ paymentId, plan }: CreateInput): Promise<CreateResult> {
      if (!cfg.MP_ACCESS_TOKEN) throw new Error('MP_ACCESS_TOKEN no configurado');

      const res = await fetch(`${API}/checkout/preferences`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${cfg.MP_ACCESS_TOKEN}`,
        },
        body: JSON.stringify({
          items: [
            {
              title: `Suscripción ${plan.id}`,
              quantity: 1,
              unit_price: plan.price,
              currency_id: plan.currency,
            },
          ],
          external_reference: paymentId,
          notification_url: `${cfg.PUBLIC_BASE_URL}/payments/webhooks/mercadopago`,
          back_urls: { success: `${cfg.PUBLIC_BASE_URL}/payments/result` },
          auto_return: 'approved',
        }),
      });

      if (!res.ok) throw new Error(`MP create ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as any;

      return {
        providerPaymentId: data.id ? String(data.id) : null,
        checkout: {
          type: 'redirect',
          url: data.init_point ?? data.sandbox_init_point,
        },
      };
    },

    async verifyWebhook({ headers, body }: WebhookInput): Promise<WebhookResult> {
      if (!cfg.MP_WEBHOOK_SECRET) throw new Error('MP_WEBHOOK_SECRET no configurado');

      const payload = JSON.parse(body || '{}');
      if (payload.type !== 'payment' || !payload.data?.id) {
        return { providerPaymentId: '', status: 'pending' };
      }

      const dataId = String(payload.data.id);
      if (!verifySignature(cfg.MP_WEBHOOK_SECRET, headers, dataId)) {
        throw new Error('firma MP inválida');
      }

      // La verdad la da la API, no el webhook.
      const res = await fetch(`${API}/v1/payments/${dataId}`, {
        headers: { authorization: `Bearer ${cfg.MP_ACCESS_TOKEN}` },
      });
      if (!res.ok) throw new Error(`MP payment ${res.status}`);
      const p = (await res.json()) as any;

      return {
        providerPaymentId: String(p.id),
        externalRef: p.external_reference ?? undefined,
        status: STATUS[p.status] ?? 'pending',
      };
    },
  };
}

function verifySignature(
  secret: string,
  headers: WebhookInput['headers'],
  dataId: string,
): boolean {
  const xSig = String(headers['x-signature'] ?? '');
  const xRequestId = String(headers['x-request-id'] ?? '');

  const parts: Record<string, string> = {};
  for (const chunk of xSig.split(',')) {
    const [k, v] = chunk.split('=');
    if (k && v) parts[k.trim()] = v.trim();
  }

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest('hex');
  return safeEqual(expected, v1);
}
