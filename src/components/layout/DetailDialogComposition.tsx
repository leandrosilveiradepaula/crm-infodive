'use client';

import type { ComponentProps } from 'react';
import { DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Keep the opportunity inspector's drawer placement and the record dialog's
 * centered placement while owning their common dimensions and header centrally. */
export function DetailDialogContent({ layout = 'record', ...props }: Omit<ComponentProps<typeof DialogContent>, 'className' | 'placement'> & { layout?: 'record' | 'inspector' }) {
    return <DialogContent
        {...props}
        data-detail-layout={layout}
        placement={layout === 'inspector' ? 'opportunity' : 'center'}
        className="ds-detail-dialog-content"
    />;
}
export function DetailDialogHeader(props: Omit<ComponentProps<'div'>, 'className'>) {
    return <div {...props} data-slot="detail-dialog-header" className="ds-deal-header border-b border-border bg-card" />;
}
export function DetailDialogActions({ className, ...props }: ComponentProps<'div'>) {
    return <div {...props} data-slot="detail-dialog-actions" className={cn('ds-deal-header-actions flex min-w-0 flex-wrap items-center gap-2', className)} />;
}
