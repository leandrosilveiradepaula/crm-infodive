'use client';

import type { ComponentProps, ReactNode } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ViewMode = 'cards' | 'list';

interface ViewToggleProps {
    view: ViewMode;
    onViewChange: (view: ViewMode) => void;
    className?: string;
    gridLabel?: string;
}

export function ViewToggleGroup({ children, className }: { children: ReactNode; className?: string }) {
    return <div role="group" aria-label="Modo de visualização" data-slot="view-toggle" className={cn('flex items-center rounded-[var(--radius-control)] border border-border bg-muted p-[var(--ds-toggle-container-padding)] gap-0.5', className)}>{children}</div>;
}

export function ViewToggleButton({ children, 'aria-pressed': selected, ...props }: Omit<ComponentProps<'button'>, 'className' | 'type'> & { 'aria-pressed': boolean }) {
    return (
        <button {...props} type="button" aria-pressed={selected} className={cn(
            'focus-ring flex items-center gap-1.5 rounded-[var(--radius-control)] p-[var(--ds-toggle-icon-padding)] transition-colors',
            selected ? 'bg-background shadow-control-ui text-foreground' : 'text-muted-foreground hover:text-foreground'
        )}>{children}</button>
    );
}

export function ViewToggle({ view, onViewChange, className, gridLabel = 'Visualização em cards' }: ViewToggleProps) {
    return (
        <ViewToggleGroup className={className}>
            <ViewToggleButton onClick={() => onViewChange('cards')} title={gridLabel} aria-label={gridLabel} aria-pressed={view === 'cards'}>
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline ds-type-control">{gridLabel === "Visualização em quadro" ? "Quadro" : "Cards"}</span>
            </ViewToggleButton>
            <ViewToggleButton onClick={() => onViewChange('list')} title="Visualização em lista" aria-label="Visualização em lista" aria-pressed={view === 'list'}>
                <List className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline ds-type-control">Lista</span>
            </ViewToggleButton>
        </ViewToggleGroup>
    );
}
