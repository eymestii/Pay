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

const API = 'https://api.nowpayments.io/v1';

const STATUS: Record<string, PaymentStatus> = {
  finished: 'paid',
  confirmed: 'paid',
  waiting: 'pending',
  confirming: 'pending',
  sending: 'pending',
  partially_paid: 'pending',
  failed: 'failed',
  expired: 'failed',
  refunded: 'refunded',
};

export function makeUsdt(cfg: Config): PaymentProvider {
  return {
    name: 'usdt',

    async create({ paymentId, plan }: CreateInput): Promise<CreateResult> {
      if (!cfg.USDT_API_KEY) throw new Error('USDT_API_KEY no configurado');

      const res = await fetch(`${API}/payment`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': cfg.USDT_API_KEY,
        },
        body: JSON.stringify({
          price_amount: plan.price,
          price_currency: plan.currency.toLowerCase(),
          pay_currency: 'usdttrc20',
          order_id: paymentId,
          order_description: `Suscripción ${plan.id}`,
          ipn_callback_url: `${cfg.PUBLIC_BASE_URL}/payments/webhooks/usdt`,
        }),
      });

      if (!res.ok) throw new Error(`USDT create ${res.status}: ${await res.text()}`);
      const d = (await res.json()) as any;

      return {
        providerPaymentId: String(d.payment_id),
        checkout: {
          type: 'crypto',
          network: 'TRC20',
          address: d.pay_address,
          amount: String(d.pay_amount),
          currency: d.pay_currency,
          expiresAt: null,
        },
      };
    },

    async verifyWebhook({ headers, body }: WebhookInput): Promise<WebhookResult> {
      if (!cfg.USDT_IPN_SECRET) throw new Error('USDT_IPN_SECRET no configurado');

      const sig = String(headers['x-nowpayments-sig'] ?? '');
      if (!verifyIpn(cfg.USDT_IPN_SECRET, body, sig)) {
        throw new Error('firma USDT inválida');
      }

      const d = JSON.parse(body || '{}');
      return {
        providerPaymentId: String(d.payment_id ?? ''),
        externalRef: d.order_id ? String(d.order_id) : undefined,
        status: STATUS[d.payment_status] ?? 'pending',
      };
    },
  };
}

function verifyIpn(secret: string, body: string, sig: string): boolean {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(body);
  } catch {
    return false;
  }

  const sorted = Object.keys(data)
    .sort()
    .reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = data[k];
      return acc;
    }, {});

  const expected = createHmac('sha512', secret)
    .update(JSON.stringify(sorted))
    .digest('hex');

  return safeEqual(expected, sig);
}
