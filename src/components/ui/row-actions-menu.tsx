'use client';

import { Fragment, useCallback, useRef, useState } from 'react';
import { MoreVertical, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export interface RowAction {
    label: string;
    ariaLabel?: string;
    icon?: LucideIcon;
    disabled?: boolean;
    destructive?: boolean;
    separatorBefore?: boolean;
    onAction: (trigger: HTMLButtonElement) => void;
}

/** Match the modal menu's interaction boundary with native keyboard isolation.
 * Inert siblings, never an ancestor of the actual menu. Preserve earlier inert
 * states (including an enclosing dialog), and include late-mounted siblings.
 */
function isolateMenuSiblings(menu: HTMLElement) {
    const previous = new Map<HTMLElement, boolean>();
    const observer = new MutationObserver(() => isolate());
    function isolate() {
        for (let node: HTMLElement | null = menu; node && node !== document.body;) {
            const parent: HTMLElement | null = node.parentElement;
            if (!parent) break;
            observer.observe(parent, { childList: true });
            for (const sibling of parent.children) {
                if (sibling === node || !(sibling instanceof HTMLElement) || /^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) continue;
                if (!previous.has(sibling)) previous.set(sibling, sibling.inert);
                sibling.inert = true;
            }
            node = parent;
        }
    }
    isolate();
    return () => {
        observer.disconnect();
        previous.forEach((wasInert, element) => { element.inert = wasInert; });
    };
}

/** The only overflow-action trigger for operational list records. Never invent actions. */
export function RowActionsMenu({ label, actions, disabled = false }: {
    label: string;
    actions: readonly (RowAction | false | null | undefined)[];
    disabled?: boolean;
}) {
    const trigger = useRef<HTMLButtonElement>(null);
    const pending = useRef<RowAction | null>(null);
    const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
    const releaseIsolation = useRef<(() => void) | null>(null);
    const restoreIsolation = useCallback(() => {
        releaseIsolation.current?.();
        releaseIsolation.current = null;
    }, []);
    const bindMenu = useCallback((node: HTMLDivElement | null) => {
        restoreIsolation();
        if (node) releaseIsolation.current = isolateMenuSiblings(node);
    }, [restoreIsolation]);
    const items = actions.filter((action): action is RowAction => Boolean(action));
    if (!items.length) return null;
    return <DropdownMenu modal={true} onOpenChange={open => {
        // A body portal is outside a modal's focus trap. Keep nested menus in
        // the active dialog and constrain collision handling to its bounds.
        if (open) setPortalContainer(trigger.current?.closest<HTMLElement>('[data-row-menu-scope], [role="dialog"]') ?? null);
    }}>
        <DropdownMenuTrigger asChild>
            <Button ref={trigger} type="button" variant="ghost" size="icon" data-slot="row-actions-trigger"
                aria-label={label} title={label} disabled={disabled || items.every(action => action.disabled)}
                onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
                <MoreVertical aria-hidden="true" />
            </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent ref={bindMenu} align="end" portalContainer={portalContainer} collisionBoundary={portalContainer ?? undefined} aria-label={label} aria-labelledby={undefined} onClick={event => event.stopPropagation()}
            onPointerDown={event => event.stopPropagation()}
            onCloseAutoFocus={event => {
                const action = pending.current;
                pending.current = null;
                restoreIsolation();
                event.preventDefault();
                const button = trigger.current;
                // Restore the real row trigger before an action opens a dialog or changes the row.
                if (button?.isConnected) { button.focus({ preventScroll: true }); if (action) action.onAction(button); }
            }}>
            {items.map((action, index) => <Fragment key={action.ariaLabel ?? action.label}>
                {index > 0 && (action.separatorBefore || (action.destructive && !items[index - 1].destructive)) && <DropdownMenuSeparator />}
                <DropdownMenuItem aria-label={action.ariaLabel ?? action.label} disabled={action.disabled}
                    className={action.destructive ? 'text-destructive-readable focus:text-destructive-readable [&_svg]:text-destructive-readable' : undefined}
                    onSelect={() => { pending.current = action; }}>
                    {action.icon && <action.icon aria-hidden="true" />}{action.label}
                </DropdownMenuItem>
            </Fragment>)}
        </DropdownMenuContent>
    </DropdownMenu>;
}
