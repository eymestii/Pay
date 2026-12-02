import type { PaymentProvider } from './types';

// Solo para desarrollo: simula un proveedor sin tocar dinero real.
export function makeFake(): PaymentProvider {
  return {
    name: 'fake',
    async create({ paymentId }) {
      return {
        providerPaymentId: `fake_${paymentId}`,
        checkout: {
          type: 'redirect',
          url: `${process.env.PUBLIC_BASE_URL ?? ''}/fake/${paymentId}`,
        },
      };
    },
    async verifyWebhook({ body }) {
      const d = JSON.parse(body || '{}');
      return {
        providerPaymentId: String(d.paymentId ?? ''),
        externalRef: d.paymentId,
        status: d.status ?? 'paid',
      };
    },
  };
}
