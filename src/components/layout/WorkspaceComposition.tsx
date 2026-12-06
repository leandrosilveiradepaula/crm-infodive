import { forwardRef, type ComponentProps, type ReactNode } from 'react';
import { Typography } from '@/components/ui/typography';
import { cn } from '@/lib/utils';

/** Semantic composition roles. Width and breakpoint belong to the shared CSS. */
export type WorkspaceSpan = 'full' | 'main' | 'aside' | 'half' | 'quarter';

export function WorkspaceFrame({ className, ...props }: ComponentProps<'div'>) {
    return <div data-workspace-frame="" className={cn('ds-workspace-stack min-w-0', className)} {...props} />;
}
export const WorkspaceGrid = forwardRef<HTMLDivElement, ComponentProps<'div'> & { layout?: 'workspace' | 'catalog' }>(function WorkspaceGrid({ className, layout = 'workspace', ...props }, ref) {
    return <div ref={ref} data-slot="workspace-grid" data-workspace-layout={layout} className={cn('ds-workspace-grid', className)} {...props} />;
});
/** Record cards have one responsive geometry; list mode and entity actions remain feature-owned. */
export function DirectoryCardGrid({ className, ...props }: ComponentProps<'div'>) {
    return <div data-slot="directory-card-grid" className={cn('ds-directory-card-grid', className)} {...props} />;
}
export function WorkspacePanel({ span, className, ...props }: ComponentProps<'div'> & { span?: WorkspaceSpan }) {
    return <div data-slot="workspace-panel" data-workspace-span={span} className={cn('ds-workspace-panel', className)} {...props} />;
}
export function WorkspacePanelHeader({ title, description, action, titleSlot, as = 'h2' }: {
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    titleSlot?: string;
    as?: 'h2' | 'h3';
}) {
    return <header data-slot="workspace-panel-header" className="ds-workspace-panel-header">
        <div className="min-w-0 flex-1">
            <Typography as={as} variant="sectionTitle" data-slot={titleSlot ?? "workspace-panel-title"} className="flex min-w-0 flex-wrap items-center gap-2">{title}</Typography>
            {description && <Typography as="p" variant="metadata" className="mt-1 [overflow-wrap:anywhere]">{description}</Typography>}
        </div>
        {action && <div className="min-w-0 max-w-full">{action}</div>}
    </header>;
}

/** A named detail section preserves a real region and one semantic heading/spacing contract. */
export function WorkspaceDetailSection({ heading, children, ...props }: Omit<ComponentProps<'section'>, 'className' | 'title'> & { heading: ReactNode }) {
    return <section {...props} data-slot="workspace-detail-section" className="ds-workspace-detail-section">
        <Typography as="h3" variant="sectionTitle">{heading}</Typography>
        <div className="ds-workspace-detail-content">{children}</div>
    </section>;
}
