# Pay

Servicio de pagos independiente. Única responsabilidad: **cobrar**.

No conoce usuarios, ni suscripciones, ni notificaciones. Recibe al usuario ya
resuelto por el módulo de auth (vía gateway interno), crea el cobro con el
proveedor elegido, y cuando el proveedor confirma emite un evento `payment.paid`
a través de un outbox.

## Stack

- TypeScript + Fastify
- SQLite nativo de Node (`node:sqlite`, sin dependencias nativas)
- Zod para validación

## Cómo correr

```bash
cp .env.example .env
npm install
npm run dev
```

```bash
curl localhost:3000/health
# {"ok":true}
```

## API

### `POST /payments/create`

Llamado por el gateway interno. Requiere firma HMAC:

```
X-User-Id: usr_123
X-Timestamp: <epoch segundos>
X-Internal-Signature: HMAC-SHA256(INTERNAL_SECRET, `${ts}.${userId}.${body}`)
```

```json
{ "plan": "premium_monthly", "method": "mercadopago" }
```

Respuesta:

```json
{ "paymentId": "pay_...", "status": "pending", "action": { "type": "redirect", "url": "..." } }
```

### Webhooks

- `POST /payments/webhooks/mercadopago` — valida `x-signature` y reconsulta el pago a la API.
- `POST /payments/webhooks/usdt` — valida `x-nowpayments-sig`.
- `POST /payments/webhooks/fake` — solo en desarrollo.

## Eventos

Al confirmarse un pago se escribe en la tabla `outbox` y un worker lo entrega a
`EVENTS_URL` con la cabecera `x-event-signature` (HMAC del body con `EVENTS_SECRET`).
Reintenta con backoff exponencial.

## Estructura

```
src/
├── server.ts
├── config.ts
├── db.ts
├── security.ts
├── events.ts
└── providers/
    ├── types.ts
    ├── index.ts
    ├── mercadopago.ts
    ├── usdt.ts
    └── fake.ts
schema.sql
```
