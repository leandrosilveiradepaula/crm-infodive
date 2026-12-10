/** What a Proposal document says. The PDF, DOCX and PPTX renderers all take it from here. */
import type { DealProduct, ProductTechDetail } from '../contracts/deal';
import { getSmartProductDescription, type SmartSpecItem } from '../contracts/formatProductDescription';
import { isHardware, isService, isSoftware, isSupport } from '../contracts/productClassification';
import type { BillingOverride } from '../contracts/proposal-editor';
import type { PdfDistributor } from '../pdf/pdfStyles';

export const DEFAULT_PROPOSAL_TITLE = 'Proposta de Solução de Infraestrutura e Licenciamento';
export const DEFAULT_NOTES_TITLE = 'Notas Adicionais';
export const DEFAULT_CONFIDENTIALITY_TEXT = 'O conteúdo deste documento destina-se exclusivamente à avaliação interna da organização destinatária. As informações aqui contidas são proprietárias e não devem ser compartilhadas com terceiros sem autorização prévia. Qualquer alteração nas premissas técnicas ou comerciais descritas implicará na necessidade de uma revisão formal das condições propostas.';
export const CONFIDENTIALITY_QUOTE = 'A integridade das informações e a proteção da estratégia de TI são pilares fundamentais desta parceria comercial.';
export const DIFFERENTIALS_BANNER = { highlight: 'Mais de 15 anos', text: 'transformando infraestruturas de TI em vantagens competitivas' };

const DEFAULT_BENEFIT_TILES = [
    { value: '99.99%', label: 'Disponibilidade Garantida' },
    { value: '50%', label: 'Redução de Custos' },
    { value: 'Zero', label: 'Tempo de Inatividade' },
];
const DEFAULT_SOFTWARE_HIGHLIGHTS = [
    { title: 'Infraestrutura Hiperconvergente (HCI)', value: 'Consolidação de recursos de computação, armazenamento e rede em uma única plataforma, simplificando a gestão e reduzindo custos operacionais.' },
    { title: 'Automação Inteligente', value: 'Automatização de tarefas de provisionamento, configuração e gerenciamento de recursos, liberando a equipe de TI para atividades estratégicas.' },
];

export function proposalDate(now = new Date()): string {
    return now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function productName(product: DealProduct, simplified: Record<string, string> = {}): string {
    return simplified[product.name] || product.display_name || product.name;
}

export function showsSku(products: readonly DealProduct[]): boolean {
    return products.some(product => product.show_sku_on_proposal !== false && !!product.sku);
}

const uniqueByName = (products: DealProduct[]) =>
    products.filter((product, index, all) => index === all.findIndex(other => other.name === product.name));

/** Technical details stored as JSON, or one per line of free text. */
function techDetails(product: DealProduct): ProductTechDetail[] {
    const source: unknown = product.description || product.tech_details;
    if (!source) return [];
    try {
        const parsed: unknown = typeof source === 'string' ? JSON.parse(source) : source;
        return Array.isArray(parsed) ? parsed as ProductTechDetail[] : [];
    } catch {
        return String(source).split('\n').filter(line => line.trim().length > 0)
            .map((line, index) => ({ description: line, quantity: 1, unit_price: 0, is_visible_on_proposal: true, id: String(index) }));
    }
}

export function specLines(product: DealProduct): SmartSpecItem[] {
    return getSmartProductDescription(techDetails(product), 1);
}

/** Capacity figures belong to the hardware page, not to a license line. */
export function licenseSpecLines(product: DealProduct): SmartSpecItem[] {
    return specLines(product).filter(spec => !['capacidade bruta', 'capacidade útil', 'efetiva']
        .some(term => spec.description.toLowerCase().includes(term)));
}

/** Null when the Proposal has no hardware, support or service Item. */
export function hardwareContent(products: DealProduct[]) {
    const items = uniqueByName(products.filter(product =>
        (isHardware(product) || isSupport(product) || isService(product)) && product.is_visible_on_proposal !== false));
    if (items.length === 0) return null;

    const highlighted: Array<{ label: string; value: string }> = [];
    for (const detail of items.flatMap(techDetails)) {
        // A highlighted detail goes to the summary grid even when it is hidden in the list.
        if (detail.is_highlighted_on_grid && detail.grid_label && !highlighted.some(spec => spec.label === detail.grid_label)) {
            highlighted.push({ label: detail.grid_label, value: detail.description });
        }
    }
    return {
        hardware: items.filter(isHardware),
        support: items.filter(isSupport),
        services: items.filter(isService),
        highlighted,
    };
}

export const HARDWARE_GROUP_TITLES = {
    hardware: 'Hardware & Infraestrutura',
    support: 'Suporte & Garantia',
    services: 'Serviços Profissionais',
} as const;

/** Null when the Proposal has no software Item. */
export function softwareContent(
    products: DealProduct[],
    highlights?: Array<{ title: string; value: string }>,
    tiles?: Array<{ value: string; label: string }>,
) {
    const items = uniqueByName(products.filter(product => isSoftware(product) && product.is_visible_on_proposal !== false));
    if (items.length === 0) return null;
    const main = items.reduce((best, current) => (current.unit_price || 0) > (best.unit_price || 0) ? current : best);
    return {
        items,
        main,
        mainSpecs: specLines(main),
        highlights: highlights?.length ? highlights : DEFAULT_SOFTWARE_HIGHLIGHTS,
        tiles: tiles?.length ? tiles : DEFAULT_BENEFIT_TILES,
    };
}

export function formatCnpj(cnpj?: string | null): string {
    if (!cnpj) return '-';
    const digits = cnpj.replace(/\D/g, '');
    if (digits.length !== 14) return cnpj;
    return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export interface BillingGroup {
    /** 'reseller': billed by the Organization. 'direct': billed by a Distributor. */
    type: 'reseller' | 'direct';
    title: string;
    name: string;
    cnpj: string;
    productNames: string;
    paymentTerms: string[];
}

const BILLING_TITLE = 'Faturamento Direto';

/** Product names without invisible characters or repetitions. */
function distinctNames(products: DealProduct[], simplified: Record<string, string>): string {
    const names = new Map<string, string>();
    for (const product of products) {
        const clean = productName(product, simplified).replace(/[\s᠎​]+/g, ' ').trim();
        if (clean && !names.has(clean.toLowerCase())) names.set(clean.toLowerCase(), clean);
    }
    return [...names.values()].join(' • ');
}

export function billingGroups(input: {
    products: DealProduct[];
    brand: { name: string; cnpj: string };
    distributors: PdfDistributor[];
    overrides: Record<string, BillingOverride>;
    simplifiedProductNames: Record<string, string>;
}): BillingGroup[] {
    const { products, brand, distributors, overrides, simplifiedProductNames } = input;
    const groups: BillingGroup[] = [];

    const own = products.filter(product => product.billing_type === 'direct' || !product.billing_type);
    if (own.length > 0) {
        const chosenCnpj = own.find(product => product.distributor_cnpj && product.distributor_cnpj.length > 5)?.distributor_cnpj;
        groups.push({
            type: 'reseller', title: BILLING_TITLE, name: brand.name, cnpj: formatCnpj(chosenCnpj || brand.cnpj),
            productNames: distinctNames(own, simplifiedProductNames), paymentTerms: [],
        });
    }

    const indirect = products.filter(product => product.billing_type === 'indirect');
    const keyOf = (product: DealProduct) => `${product.distributor_id || ''}|${product.distributor_cnpj || ''}`;
    for (const key of new Set(indirect.map(keyOf))) {
        const grouped = indirect.filter(product => keyOf(product) === key);
        const [distributorId, productCnpj] = key.split('|');
        const distributor = distributors.find(entry => entry.id === distributorId);
        const override = distributor ? overrides[distributor.id] : undefined;
        const branch = distributor?.account_branches?.find(entry => entry.cnpj === productCnpj);
        const terms = override?.paymentTerms ?? branch?.payment_terms ?? distributor?.payment_terms;
        groups.push({
            type: 'direct', title: BILLING_TITLE,
            name: branch?.name || override?.selectedBranchName || distributor?.name || 'Distribuidor',
            // The CNPJ chosen on the Item wins over the editor override and the Distributor's own.
            cnpj: formatCnpj(productCnpj || override?.selectedCnpj || distributor?.cnpj),
            productNames: distinctNames(grouped, simplifiedProductNames),
            paymentTerms: (terms ?? '').split(';').map(term => term.trim()).filter(Boolean),
        });
    }
    return groups;
}
