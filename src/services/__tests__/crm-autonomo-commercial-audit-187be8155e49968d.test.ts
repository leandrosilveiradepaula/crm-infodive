import { expect, it, vi } from 'vitest';
import { commercialRpcError } from '../../lib/commercial-rpc-errors';

it('only translates primitive string identifiers without coercing other messages', () => {
    const fallback = 'Falha comercial.';
    const toString = vi.fn(() => 'CRM_CONTACT_DENIED');
    const toPrimitive = vi.fn((): string => { throw new Error('unexpected coercion'); });
    const runtimeError = (message: unknown) => ({ message }) as { message?: string };

    expect(commercialRpcError(runtimeError({ toString }), fallback)).toBe(fallback);
    expect(toString).not.toHaveBeenCalled();
    expect(commercialRpcError(runtimeError({ [Symbol.toPrimitive]: toPrimitive }), fallback)).toBe(fallback);
    expect(toPrimitive).not.toHaveBeenCalled();
    expect(commercialRpcError({ message: 'CRM_CONTACT_DENIED' }, fallback))
        .toBe('Contato não encontrado ou acesso negado.');
    expect(commercialRpcError({ message: 'CRM_UNKNOWN' }, fallback)).toBe(fallback);
});
