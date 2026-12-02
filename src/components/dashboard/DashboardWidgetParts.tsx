import type { ReactNode } from 'react';
import { Typography } from '@/components/ui/typography';
import { cn } from '@/lib/utils';

export function DashboardWidgetTitle({ children, className }: { children: ReactNode; className?: string }) {
    return <Typography as="h2" variant="sectionTitle" data-slot="dashboard-widget-title"
        className={cn("flex min-w-0 items-center gap-2", className)}>{children}</Typography>;
}

/** Shared panel hierarchy: heading and context on the left, optional secondary
 * action/value on the right. Content owns its height; no decorative spacer. */
export function DashboardWidgetHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
    return <header className="ds-dashboard-widget-header">
        <div className="min-w-0 flex-1">
            <DashboardWidgetTitle>{title}</DashboardWidgetTitle>
            {description && <Typography as="p" variant="metadata" className="mt-1">{description}</Typography>}
        </div>
        {action && <div className="shrink-0 max-w-full">{action}</div>}
    </header>;
}
