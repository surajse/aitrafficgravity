/**
 * Hostinger Business finite 15-minute Node.js cron entrypoint.
 * Scheduled via hPanel UTC cron (<255 chars, zero '%' characters):
 *   *\/15 * * * *  (see HOSTINGER_CRON_COMMAND in src/lib/meter-flush.ts)
 *
 * Queries aggregated `bot_rollups_15m` rows for paying Dodo customers and
 * flushes idempotent `ai.edge.events` batches (max 1,000 events/batch).
 */
import { flushDodoMeters, loadPendingMeterEvents } from "../src/lib/meter-flush";

async function main() {
  const meterEvents = await loadPendingMeterEvents();
  const summary = await flushDodoMeters(meterEvents);
  console.log(JSON.stringify({ ok: true, ...summary }));
}

main().catch((error: unknown) => {
  console.error("[flush-dodo-meters] failed:", error);
  process.exit(1);
});
