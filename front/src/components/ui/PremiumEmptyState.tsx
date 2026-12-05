'use client';

import React from 'react';
import { LucideIcon, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface PremiumEmptyStateProps {
    icon: LucideIcon;
    title: string;
    description: string;
    actionLabel?: string;
    onAction?: () => void;
    variant?: 'default' | 'compact' | 'inline';
}

export function PremiumEmptyState({
    icon: Icon,
    title,
    description,
    actionLabel,
    onAction,
    variant = 'default'
}: PremiumEmptyStateProps) {
    if (variant === 'inline') {
        return (
            <div className="flex min-w-0 items-start gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-[var(--ds-card-padding-inline)] text-left">
                <div className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-surface-subtle">
                    <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="ds-type-emphasis text-foreground">{title}</h3>
                    <p className="ds-type-body text-foreground [overflow-wrap:anywhere]">{description}</p>
                    {actionLabel && onAction && (
                        <Button onClick={onAction} variant="outline" className="mt-2">
                            <Plus className="size-4" /> {actionLabel}
                        </Button>
                    )}
                </div>
            </div>
        );
    }

    const isCompact = variant === 'compact';

    return (
        <div className={`flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-border bg-card ${isCompact ? 'p-3 sm:p-4' : 'p-4 sm:p-6'} text-center`}>
            <div className={`relative ${isCompact ? 'mb-2' : 'mb-3'}`}>
                <div className={`grid place-items-center bg-surface-subtle ${isCompact ? 'size-10 rounded-[var(--radius-control)]' : 'size-12 rounded-[var(--radius-panel)]'}`}>
                    <Icon className={`${isCompact ? 'size-5' : 'size-6'} text-muted-foreground`} aria-hidden="true" />
                </div>
            </div>

            <h3 className={`${isCompact ? 'text-body-ui' : 'text-section-title'} font-semibold text-foreground tracking-normal mb-2`}>{title}</h3>
            <p className={`${isCompact ? 'text-metadata-ui' : 'text-body-ui'} text-foreground max-w-xs mx-auto leading-relaxed ${!isCompact && actionLabel ? 'mb-6' : ''}`}>
                {description}
            </p>

            {!isCompact && actionLabel && onAction && (
                <Button 
                    onClick={onAction}
                    className="h-10 px-5"
                >
                    <Plus className="h-4 w-4" />
                    {actionLabel}
                </Button>
            )}
        </div>
    );
}
