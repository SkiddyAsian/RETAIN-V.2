import { advanceFor, getCompSelection } from "./comp";
import type { Sql } from "./sql";

export async function commissionSchedule(sql: Sql, agentId: string) {
  const selected = await getCompSelection(sql, agentId);
  const products = await sql.all<{
    id: string;
    division: string;
    carrier: string;
    mark: string;
    product: string;
    is_main: number;
    sort_order: number;
  }>("SELECT id, division, carrier, mark, product, is_main, sort_order FROM commission_schedule_products ORDER BY sort_order");
  const rates = await sql.all<{ product_id: string; level: string; rate: number | null }>(
    "SELECT product_id, level, rate FROM commission_schedule_rates",
  );
  const byProduct = new Map<string, { level: string; rate: number | null }[]>();
  for (const row of rates) {
    const list = byProduct.get(row.product_id) ?? [];
    list.push({ level: row.level, rate: row.rate });
    byProduct.set(row.product_id, list);
  }
  const carriers = [...new Set(products.map((row) => row.carrier))];
  const advances: Record<string, { months: number; percent: number; label: string }> = {};
  for (const carrier of carriers) {
    const term = await advanceFor(sql, agentId, carrier, selected.advancePercent);
    advances[carrier] = { months: term.months, percent: term.percent, label: term.label };
  }
  return {
    division: selected.comp.division,
    level: selected.comp.level,
    products: products.map((row) => ({
      id: row.id,
      division: row.division,
      carrier: row.carrier,
      mark: row.mark,
      product: row.product.replaceAll(" — ", " - ").replaceAll("—", "-"),
      main: Boolean(row.is_main),
      rates: byProduct.get(row.id) ?? [],
    })),
    advances,
  };
}
