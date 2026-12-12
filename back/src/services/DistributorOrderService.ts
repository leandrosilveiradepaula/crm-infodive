import ExcelJS from 'exceljs';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'node:url';
import { CrmApiError } from '../contracts/api-rpc';
import type { IngramBilling } from '../contracts/order';
import { ActorUnavailableError, withActor, type Actor } from '../db/actor';
import { totalOrderItems } from '../domain/order';
import { requireActorPermission } from '../lib/server-authorization';
import { findAccountById } from '../repositories/accounts-repository';
import { findOpportunity } from '../repositories/opportunities-repository';
import { findOrganization } from '../repositories/organizations-repository';
import { listOrders } from '../repositories/sales-orders-repository';

const DISTRIBUTOR_TEMPLATE_FILENAME = 'FORMULÁRIO DE PEDIDOS HW Ingram.xlsx';

function resolveDistributorTemplatePath(): string | null {
    const cwd = process.cwd();
    const candidates: string[] = [];
    try {
        const currentDir = path.dirname(fileURLToPath(import.meta.url));
        candidates.push(path.resolve(currentDir, '../../assets/templates', DISTRIBUTOR_TEMPLATE_FILENAME));
    } catch {
        // Ignore when bundled without a file URL
    }
    candidates.push(
        path.resolve(cwd, 'back', 'assets', 'templates', DISTRIBUTOR_TEMPLATE_FILENAME),
        path.resolve(cwd, '..', 'back', 'assets', 'templates', DISTRIBUTOR_TEMPLATE_FILENAME),
    );
    return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

export interface DistributorOrderExtraData {
    // Basic Info
    bidNumber?: string;
    billingType?: 'reseller' | 'end_user';
    paymentTerms?: string;

    // Dealer Overrides
    dealerName?: string;
    dealerCnpj?: string;

    // User Overrides
    userName?: string;
    userCnpj?: string;
    userIe?: string;
    userAddress?: string;
    userNeighborhood?: string;
    userZip?: string;
    userCity?: string;
    userState?: string;
    userContact?: string;
    userPhone?: string;
    userEmail?: string;

    // Product Overrides
    products?: Array<{
        sku: string;
        quantity: number;
        unitPrice: number;
    }>;
}

export class DistributorOrderInputError extends Error {}

async function loadTemplate() {
    const templatePath = resolveDistributorTemplatePath();
    if (!templatePath) throw new Error('Modelo do formulário Ingram indisponível.');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);
    const worksheet = workbook.getWorksheet('Pedido HW');
    if (!worksheet) throw new Error('Aba do formulário Ingram indisponível.');
    return { workbook, worksheet };
}

export function createDistributorOrderService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    return {
        async generate(actor: Actor, orderId: string, billing: IngramBilling) {
            requireActorPermission(actor, 'orders:edit', { organizationId: actor.organizationId });
            let sources;
            try {
                sources = await runWithActor(actor, async tx => {
                    const [order] = await listOrders(tx, { id: orderId });
                    if (!order) throw new CrmApiError('CRM_NOT_FOUND');
                    const products = order.items.map(item => ({
                        sku: item.sku || item.name,
                        quantity: item.quantity,
                        unitPrice: item.unit_price_cents / 100,
                    }));
                    const validatedProducts = validateDistributorProducts(products);
                    const opportunity = order.deal_id ? await findOpportunity(tx, order.deal_id) : undefined;
                    const account = opportunity?.account_id ? await findAccountById(tx, opportunity.account_id) : null;
                    const organization = await findOrganization(tx);
                    return { order, products: validatedProducts, account, organization };
                });
            } catch (error) {
                if (error instanceof ActorUnavailableError) throw new CrmApiError('CRM_UNAUTHENTICATED');
                if (error instanceof DistributorOrderInputError) throw new CrmApiError('CRM_VALIDATION', error.message);
                throw error;
            }

            const { order, products, account, organization } = sources;
            const { workbook, worksheet } = await loadTemplate();
            const contact = account?.contacts.find(person => person.is_primary) ?? account?.contacts[0];
            const street = [account?.street, account?.number].filter(Boolean).join(', ');
            const address = [street, account?.complement].filter(Boolean).join(' ');
            const values = {
                C9: organization.name, C10: organization.cnpj, C11: order.id.slice(0, 8),
                C14: account?.name ?? order.customer_name, C15: account?.cnpj, C16: account?.ie,
                C17: address, C18: account?.neighborhood, F18: `CEP: ${account?.zip ?? ''}`,
                C19: account?.city, F19: `Estado: ${account?.state ?? ''}`,
                C20: contact?.name, C21: contact?.mobile_phone || contact?.landline_phone, C22: contact?.email,
                E26: null, B34: null,
                E29: billing === 'revenda' ? 'X' : null,
                G29: billing === 'usuario_final' ? 'X' : null,
            };
            for (const [cell, value] of Object.entries(values)) worksheet.getCell(cell).value = value ?? null;

            const [unitColumn, totalColumn] = billing === 'revenda' ? ['D', 'E'] : ['F', 'G'];
            for (let index = 0; index < 8; index++) {
                const row = 39 + index;
                for (const column of ['B', 'C', 'D', 'E', 'F', 'G']) worksheet.getCell(`${column}${row}`).value = null;
                const product = products[index];
                if (!product) continue;
                worksheet.getCell(`B${row}`).value = product.sku;
                worksheet.getCell(`C${row}`).value = product.quantity;
                worksheet.getCell(`${unitColumn}${row}`).value = product.unitPrice;
                worksheet.getCell(`${totalColumn}${row}`).value = totalOrderItems([order.items[index]]) / 100;
            }
            const total = totalOrderItems(order.items) / 100;
            for (const column of ['E', 'G']) {
                worksheet.getCell(`${column}47`).value = {
                    formula: `SUM(${column}39:${column}46)`, result: column === totalColumn ? total : 0,
                };
            }
            return {
                buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
                fileName: `Pedido_Ingram_${order.id.slice(0, 8)}.xlsx`,
            };
        },
    };
}

/** The original template has precisely eight rows. Reject incomplete or
 * oversized input instead of silently dropping items or inventing amounts. */
export function validateDistributorProducts(value: unknown): Array<{sku:string;quantity:number;unitPrice:number}> {
    if(!Array.isArray(value)||value.length<1||value.length>8)
        throw new DistributorOrderInputError('O formulário do distribuidor comporta de 1 a 8 itens. Revise a seleção antes de baixar.');
    return value.map(item=>{
        if(!item||typeof item!=='object'||typeof item.sku!=='string'||!item.sku.trim()||item.sku.length>300||
            (typeof item.quantity!=='number'&&typeof item.quantity!=='string')||
            (typeof item.unitPrice!=='number'&&typeof item.unitPrice!=='string')||
            String(item.quantity).trim()===''||String(item.unitPrice).trim()==='')
            throw new DistributorOrderInputError('Produto, quantidade ou preço do formulário inválido.');
        const quantity=Number(item.quantity),unitPrice=Number(item.unitPrice);
        if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(unitPrice)||unitPrice<0||!Number.isFinite(quantity*unitPrice))
            throw new DistributorOrderInputError('Produto, quantidade ou preço do formulário inválido.');
        return {sku:item.sku.trim(),quantity,unitPrice};
    });
}
