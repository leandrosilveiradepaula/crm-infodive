'use client';

import { Copy, Edit, Trash2 } from 'lucide-react';
import {
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import type { Automation } from '@/types/automation';

interface AutomationActionsMenuContentProps {
    automation: Automation;
    canManage: boolean;
    pendingId: string | null;
    onEdit: (automation: Automation) => void;
    onDuplicate: (automation: Automation) => void;
    onDelete: (automation: Automation) => void;
}

export function AutomationActionsMenuContent({
    automation,
    canManage,
    pendingId,
    onEdit,
    onDuplicate,
    onDelete,
}: AutomationActionsMenuContentProps) {
    return (
        <DropdownMenuContent align="end" className="w-48 bg-card border-border p-2 rounded-[var(--radius-panel)] shadow-overlay-ui">
            <DropdownMenuItem
                disabled={!canManage || !!pendingId || automation.runtimeState !== 'ready'}
                onClick={() => onEdit(automation)}
                className="flex items-center gap-3 p-3 rounded-[var(--radius-panel)] cursor-pointer hover:bg-muted transition-all font-bold group"
            >
                <Edit className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
                Editar Fluxo
            </DropdownMenuItem>
            <DropdownMenuItem
                disabled={!canManage || !!pendingId || automation.runtimeState !== 'ready'}
                onClick={() => onDuplicate(automation)}
                className="flex items-center gap-3 p-3 rounded-[var(--radius-panel)] cursor-pointer hover:bg-muted transition-all font-bold group"
            >
                <Copy className="h-4 w-4 text-success-readable group-hover:scale-110 transition-transform" />
                Duplicar
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border my-1" />
            <DropdownMenuItem
                disabled={!canManage || !!pendingId || automation.runtimeState === 'legacy' || automation.enabled || automation.executionCount > 0}
                onClick={() => onDelete(automation)}
                className="flex items-center gap-3 p-3 rounded-[var(--radius-panel)] cursor-pointer hover:bg-destructive-subtle text-destructive-readable transition-all font-bold group"
            >
                <Trash2 className="h-4 w-4 group-hover:scale-110 transition-transform text-destructive-readable" />
                Excluir
            </DropdownMenuItem>
        </DropdownMenuContent>
    );
}
