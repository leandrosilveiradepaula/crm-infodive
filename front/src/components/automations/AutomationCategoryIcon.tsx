'use client';

import { Bell, RefreshCw, Settings, UserPlus } from 'lucide-react';
import type { Automation } from '@/types/automation';

interface AutomationCategoryIconProps {
    category?: Automation['category'];
}

export function AutomationCategoryIcon({ category }: AutomationCategoryIconProps) {
    switch (category) {
        case 'followup':
            return <RefreshCw className="h-5 w-5 text-primary" />;
        case 'alert':
            return <Bell className="h-5 w-5 text-warning-readable" />;
        case 'welcome':
            return <UserPlus className="h-5 w-5 text-success-readable" />;
        default:
            return <Settings className="h-5 w-5 text-muted-foreground" />;
    }
}
