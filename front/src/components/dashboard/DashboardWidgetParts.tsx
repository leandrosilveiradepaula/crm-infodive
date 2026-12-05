import type { ReactNode } from 'react';
import { Typography } from '@/components/ui/typography';
import { cn } from '@/lib/utils';

export function DashboardWidgetTitle({ children, className }: { children: ReactNode; className?: string }) {
    return <Typography as="h2" variant="sectionTitle" data-slot="dashboard-widget-title"
        className={cn("flex min-w-0 items-center gap-2", className)}>{children}</Typography>;
}
