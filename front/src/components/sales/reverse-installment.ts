import { toast } from 'sonner';
import { reverseInstallmentPayment } from '@/api-clients/sales';

export async function reverseInstallment(installmentId: string, onSuccess: () => Promise<void>) {
    try {
        await reverseInstallmentPayment(installmentId);
    } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Não foi possível estornar o pagamento.');
        return;
    }
    toast.success('Pagamento estornado. A parcela voltou a pendente.');
    await onSuccess();
}
