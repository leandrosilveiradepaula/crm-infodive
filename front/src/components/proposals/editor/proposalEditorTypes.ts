import type { SectionId } from '@/hooks/useProposalEditorState';
import { FileText, Shield, Eye, Cpu, Monitor, Type, DollarSign, Award } from 'lucide-react';
import type React from 'react';

export interface EditorDistributor {
    id: string;
    name: string;
    cnpj: string | null;
    payment_terms: string | null;
    logo_url: string | null;
    account_branches: Array<{ id: string; name: string; cnpj: string | null }>;
    account_contacts: Array<{
        id: string;
        name: string;
        email: string | null;
        mobile_phone: string | null;
        landline_phone: string | null;
        role: string | null;
    }>;
}

export const SECTION_ICONS: Record<SectionId, React.ElementType> = {
    cover: FileText,
    confidentiality: Shield,
    overview: Eye,
    hardware: Cpu,
    software: Monitor,
    custom_notes: Type,
    investment: DollarSign,
    differentials: Award,
};
