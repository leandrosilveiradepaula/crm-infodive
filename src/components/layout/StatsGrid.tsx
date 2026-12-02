'use client';

import React from 'react';
import { LucideIcon } from 'lucide-react';
import { statToneClasses, type StatTone } from '@/design-system/stat-tones';

export interface StatItem {
    label: string;
    value: string | number;
    description: string;
    icon: LucideIcon;
    tone?: StatTone;
    /** @deprecated Legacy compatibility only. Styling comes from tone. */
    color?: string;
    /** @deprecated Legacy compatibility only. Styling comes from tone. */
    gradient?: string;
    /** @deprecated Legacy compatibility only. Styling comes from tone. */
    border?: string;
    onClick?: () => void;
}

interface StatsGridProps {
    items: StatItem[];
    density?: 'standard' | 'directory';
    presentation?: 'cards' | 'band';
}

export function StatsGrid({ items, density = 'standard', presentation = 'cards' }: StatsGridProps) {
    const band = presentation === 'band';
    const columns = items.length === 1 ? 'grid-cols-1' : 'grid-cols-2';
    const desktopColumns = items.length === 3 ? 'xl:grid-cols-3' : 'xl:grid-cols-4';
    return (
        <section aria-label="Resumo" data-qa-region="stats" data-density={density} data-presentation={presentation} className={`grid ${columns} sm:grid-cols-2 ${desktopColumns} ${band ? "ds-stats-band" : "gap-[var(--ds-stat-gap)]"}`}>
            {items.map((stat, index) => {
                const Icon = stat.icon;
                const isClickable = !!stat.onClick;
                const tone = stat.tone ?? 'neutral';
                const tileClasses = `group relative min-w-0 p-[var(--ds-stat-compact-padding)] sm:min-h-[var(--ds-stat-min-height)] sm:p-[var(--ds-stat-padding)] ${items.length > 1 && items.length % 2 === 1 && index === items.length - 1 ? 'col-span-2 sm:col-span-1' : ''} overflow-hidden bg-card text-left ${band ? "ds-stats-band-tile" : "rounded-[var(--radius-panel)] border border-border shadow-card-ui"} transition-[border-color,box-shadow,transform] ${isClickable ? 'cursor-pointer hover:border-primary/30 hover:bg-surface-subtle focus-ring' : 'cursor-default'}`;
                const tileContent = (
                    <>
                        <div className="relative flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="ds-type-label text-foreground [overflow-wrap:anywhere]">{stat.label}</p>
                                <p className="ds-type-metric mt-1 [overflow-wrap:anywhere] tabular-nums text-foreground sm:mt-1">
                                    {stat.value}
                                </p>
                            </div>
                            <div data-slot="stat-icon" data-tone={tone} className={`hidden sm:grid size-[var(--ds-stat-icon-size)] shrink-0 place-items-center rounded-[var(--radius-control)] ${statToneClasses[tone]}`}>
                                <Icon className="size-4" aria-hidden="true" />
                            </div>
                        </div>
                        <p className="relative mt-1 ds-type-metadata text-muted-foreground [overflow-wrap:anywhere] sm:mt-1">{stat.description}</p>
                    </>
                );

                return isClickable ? (
                    <button key={index} data-slot="stats-tile" type="button" onClick={stat.onClick} className={tileClasses}>
                        {tileContent}
                    </button>
                ) : (
                    <div key={index} data-slot="stats-tile" className={tileClasses}>
                        {tileContent}
                    </div>
                );
            })}
        </section>
    );
}
