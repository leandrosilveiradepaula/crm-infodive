'use client';

import React from 'react';
import { GripVertical } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Switch } from '@/components/ui/switch';
import type { SectionDef } from '@/hooks/useProposalEditorState';
import { SECTION_ICONS } from './proposalEditorTypes';

interface SortableSectionItemProps {
    section: SectionDef;
    isSelected: boolean;
    onSelect: () => void;
    onToggle: () => void;
}

export function SortableSectionItem({
    section,
    isSelected,
    onSelect,
    onToggle,
}: SortableSectionItemProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : undefined,
        opacity: isDragging ? 0.7 : 1,
    };
    const Icon = SECTION_ICONS[section.id];

    return (
        <div
            ref={setNodeRef}
            style={style}
            onClick={() => section.enabled && onSelect()}
            className={`group flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-control)] mb-1 transition-all cursor-pointer
                ${isSelected
                    ? 'bg-primary/8 border-l-2 border-primary'
                    : 'hover:bg-muted/50 border-l-2 border-transparent'
                }
                ${!section.enabled ? 'cursor-default' : ''}
                ${isDragging ? 'shadow-card-ui ring-1 ring-primary/20' : ''}
            `}
        >
            <div
                {...attributes}
                {...listeners}
                aria-label={`Reordenar ${section.label}`}
                className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground focus-ring"
                onClick={(e) => e.stopPropagation()}
            >
                <GripVertical className="w-3 h-3" />
            </div>
            <Icon className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`} />
            <button
                type="button"
                aria-label={`Editar seção ${section.label}`}
                aria-pressed={isSelected}
                disabled={!section.enabled}
                onClick={(event) => {
                    event.stopPropagation();
                    onSelect();
                }}
                className={`text-metadata-ui flex-1 min-w-0 truncate text-left focus-ring ${isSelected ? 'font-bold text-foreground' : 'text-muted-foreground'}`}
            >
                {section.label}
            </button>
            <Switch
                aria-label={`Ativar ${section.label}`}
                checked={section.enabled}
                onCheckedChange={() => onToggle()}
                onClick={(e) => e.stopPropagation()}
                className="scale-[0.55]"
            />
        </div>
    );
}
