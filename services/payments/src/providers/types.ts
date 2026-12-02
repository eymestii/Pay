export type PaymentStatus = 'paid' | 'pending' | 'failed' | 'refunded';

export interface Plan {
  id: string;
  days: number;
  price: number;
  currency: string;
}

export interface CheckoutAction {
  type: 'redirect' | 'crypto';
  [k: string]: unknown;
}

export interface CreateInput {
  paymentId: string;
  userId: string;
  plan: Plan;
}

export interface CreateResult {
  providerPaymentId: string | null;
  checkout: CheckoutAction;
}

export interface WebhookInput {
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

export interface WebhookResult {
  providerPaymentId: string;
  status: PaymentStatus;
  externalRef?: string;
}

export interface PaymentProvider {
  name: string;
  create(input: CreateInput): Promise<CreateResult>;
  verifyWebhook(input: WebhookInput): Promise<WebhookResult>;
}
