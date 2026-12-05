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
                className="bg-background border-border text-foreground h-[34px] rounded-[var(--radius-panel)] text-metadata-ui font-bold focus:ring-1 focus:ring-primary border"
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
