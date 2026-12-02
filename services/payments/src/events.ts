import type { DB } from './db';
import type { Config } from './config';
import { hmacHex } from './security';

export function enqueue(db: DB, type: string, payload: unknown): void {
  db.prepare('INSERT INTO outbox (event_type, payload) VALUES (?, ?)').run(
    type,
    JSON.stringify(payload),
  );
}

export function startOutboxWorker(db: DB, cfg: Config): () => void {
  const tick = async () => {
    const rows = db
      .prepare(
        `SELECT * FROM outbox
         WHERE delivered_at IS NULL AND next_attempt_at <= datetime('now')
         ORDER BY id LIMIT 20`,
      )
      .all() as any[];

    for (const row of rows) {
      try {
        const signature = hmacHex(cfg.EVENTS_SECRET, row.payload);
        const res = await fetch(cfg.EVENTS_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-event-type': row.event_type,
            'x-event-signature': signature,
          },
          body: row.payload,
        });
        if (!res.ok) throw new Error(`status ${res.status}`);

        db.prepare(`UPDATE outbox SET delivered_at = datetime('now') WHERE id = ?`).run(row.id);
      } catch (err) {
        const attempts = row.attempts + 1;
        const delay = Math.min(300, 2 ** attempts);
        db.prepare(
          `UPDATE outbox SET attempts = ?, next_attempt_at = datetime('now', ?) WHERE id = ?`,
        ).run(attempts, `+${delay} seconds`, row.id);
        console.error(`outbox ${row.id} falló (intento ${attempts}):`, err);
      }
    }
  };

  const timer = setInterval(() => void tick(), 3000);
  void tick();
  return () => clearInterval(timer);
}
