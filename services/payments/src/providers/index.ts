import type { Config } from '../config';
import type { PaymentProvider } from './types';
import { makeMercadoPago } from './mercadopago';
import { makeUsdt } from './usdt';
import { makeFake } from './fake';

export function buildProviders(cfg: Config): Map<string, PaymentProvider> {
  const list: PaymentProvider[] = [makeMercadoPago(cfg), makeUsdt(cfg)];
  if (process.env.NODE_ENV !== 'production') list.push(makeFake());
  return new Map(list.map((p) => [p.name, p]));
}
