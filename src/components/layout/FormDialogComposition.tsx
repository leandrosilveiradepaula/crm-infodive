'use client';

import type { ComponentProps, ReactNode } from 'react';
import { DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

/** Width variants express the amount of form content, not module-specific styling. */
export type FormDialogWidth = 'compact' | 'regular' | 'wide';

export function FormDialogContent({ width = 'regular', showCloseButton = true, ...props }: Omit<ComponentProps<typeof DialogContent>, 'className' | 'placement'> & { width?: FormDialogWidth }) {
    return <DialogContent {...props} className="ds-form-dialog-content" data-form-width={width} data-form-close={showCloseButton} showCloseButton={showCloseButton} placement="center" />;
}

export function FormDialogHeader({ title, description, action }: { title: ReactNode; description: ReactNode; action?: ReactNode }) {
    return <DialogHeader className="ds-form-dialog-header">
        <div className="ds-form-dialog-title-group">
            <DialogTitle className="ds-type-section-title text-foreground">{title}</DialogTitle>
            <DialogDescription className="ds-type-body text-muted-foreground">{description}</DialogDescription>
        </div>
        {action && <div className="ds-form-dialog-header-action">{action}</div>}
    </DialogHeader>;
}

/** The submit footer stays outside the scrolling fields, but inside the native form. */
export function FormDialogForm(props: Omit<ComponentProps<'form'>, 'className'>) {
    return <form {...props} data-slot="form-dialog-form" className="ds-form-dialog-form" />;
}

export function FormDialogFields({ layout = 'stack', ...props }: Omit<ComponentProps<'div'>, 'className'> & { layout?: 'stack' | 'two-column' }) {
    return <div {...props} data-slot="form-dialog-fields" data-form-layout={layout} className="ds-form-dialog-fields" />;
}

export function FormDialogFooter(props: Omit<ComponentProps<typeof DialogFooter>, 'className'>) {
    return <DialogFooter {...props} className="ds-form-dialog-footer" />;
}
