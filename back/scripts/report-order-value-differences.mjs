// Story 6.8: read-only report for the owner. For each existing Order it lists the stored total and the total under the
// single sale value rule (monthly Item x12; optional Item only if bought). Orders created before 6.8 do not record which
// optional Items were bought, so both extremes are shown. Nothing is written: the session is READ ONLY.
// Usage: CRM_REPORT_DATABASE_URL=<local or approved read-only DSN> node scripts/report-order-value-differences.mjs
import pg from 'pg';

const dsn = process.env.CRM_REPORT_DATABASE_URL;
if (!dsn) {
    console.error('Set CRM_REPORT_DATABASE_URL to a local or explicitly approved read-only database.');
    process.exit(1);
}
const client = new pg.Client({ connectionString: dsn });
try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query(`
        SELECT o.id AS order_id, o.deal_id, o.status, o.total AS stored_total,
               COALESCE(SUM(i.quantity * i.unit_price * CASE WHEN i.pricing_model = 'monthly' THEN 12 ELSE 1 END)
                   FILTER (WHERE NOT i.is_optional), 0) AS new_total_no_optional_bought,
               COALESCE(SUM(i.quantity * i.unit_price * CASE WHEN i.pricing_model = 'monthly' THEN 12 ELSE 1 END), 0)
                   AS new_total_all_optional_bought
        FROM public.sales_orders o
        LEFT JOIN public.sales_order_items i ON i.sales_order_id = o.id
        GROUP BY o.id ORDER BY o.created_at`);
    await client.query('ROLLBACK');
    const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    console.log('order_id;deal_id;status;stored_total;new_total_no_optional_bought;new_total_all_optional_bought;paid_or_frozen');
    for (const row of rows) {
        // A paid Commission never changes (Story 6.8): its Order is flagged so nobody recalculates it.
        const frozen = row.status === 'comissao_paga';
        console.log([row.order_id, row.deal_id, row.status, row.stored_total, row.new_total_no_optional_bought,
            row.new_total_all_optional_bought, frozen].map(cell).join(';'));
    }
} catch (error) {
    console.error('Report failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
} finally {
    await client.end().catch(() => undefined);
}
