import type { ReactNode } from 'react';
import { Typography } from '@/components/ui/typography';
import { cn } from '@/lib/utils';
import { WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';

export function DashboardWidgetTitle({ children, className }: { children: ReactNode; className?: string }) {
    return <Typography as="h2" variant="sectionTitle" data-slot="dashboard-widget-title"
        className={cn("flex min-w-0 items-center gap-2", className)}>{children}</Typography>;
}

/** Shared panel hierarchy: heading and context on the left, optional secondary
 * action/value on the right. Content owns its height; no decorative spacer. */
export function DashboardWidgetHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
    return <WorkspacePanelHeader title={title} description={description} action={action} titleSlot="dashboard-widget-title" />;
}
