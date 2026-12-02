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
    items: readonly StatItem[];
    density?: 'standard' | 'directory' | 'compact';
    label?: string;
}

export function StatsGrid({ items, density = 'standard', label = 'Resumo' }: StatsGridProps) {
    const columns = items.length === 1 ? 'grid-cols-1' : 'grid-cols-2';
    const desktopColumns = items.length === 1 ? 'xl:grid-cols-1' : items.length === 2 ? 'xl:grid-cols-2' : items.length === 3 || items.length === 6 ? 'xl:grid-cols-3' : 'xl:grid-cols-4';
    return (
        <section aria-label={label} data-qa-region="stats" data-density={density} data-presentation="band" className={`grid ${columns} ${desktopColumns} ds-stats-band`}>
            {items.map((stat, index) => {
                const Icon = stat.icon;
                const isClickable = !!stat.onClick;
                const tone = stat.tone ?? 'neutral';
                const tileClasses = `group relative min-w-0 ${density === 'compact' ? 'p-[var(--ds-summary-compact-padding)]' : 'p-[var(--ds-stat-compact-padding)] sm:min-h-[var(--ds-stat-min-height)] sm:p-[var(--ds-stat-padding)]'} ${items.length === 3 && index === 2 ? 'col-span-2 xl:col-span-1' : items.length === 5 && index === 4 ? 'col-span-2 xl:col-span-4' : items.length === 7 && index === 6 ? 'col-span-2 xl:col-span-2' : ''} overflow-hidden bg-card text-left ds-stats-band-tile transition-[border-color,box-shadow,transform] ${isClickable ? 'cursor-pointer hover:border-primary/30 hover:bg-surface-subtle focus-ring' : 'cursor-default'}`;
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
