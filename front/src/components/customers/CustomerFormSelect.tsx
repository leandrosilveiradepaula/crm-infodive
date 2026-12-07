'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface CustomerFormSelectOption {
    readonly value: string;
    readonly label: string;
}

interface CustomerFormSelectProps {
    id: string;
    ariaLabel: string;
    value?: string;
    options: readonly CustomerFormSelectOption[];
    onValueChange: (value: string) => void;
}

export function CustomerFormSelect({
    id,
    ariaLabel,
    value,
    options,
    onValueChange,
}: CustomerFormSelectProps) {
    return (
        <Select value={value} onValueChange={onValueChange}>
            <SelectTrigger
                id={id}
                aria-label={ariaLabel}
                className="w-full h-[var(--ds-control-height-default)]"
            >
                <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-popover-foreground">
                {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
