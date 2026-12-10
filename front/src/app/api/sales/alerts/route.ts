import { handleLegacySalesAlertsGet } from "@crm/back/api/sales-alerts";
import { runWithNextContext } from "@/lib/next-request-adapter";

// Story 8.1 removes this compatibility adapter when orders are ported.
export async function GET(request: Request) {
    return runWithNextContext(() => handleLegacySalesAlertsGet(), request);
}
