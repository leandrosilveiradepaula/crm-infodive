import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RoleSelect } from '@/components/settings/RoleSelect';

describe('FR-3 role selection', () => {
    it('offers only the three canonical profile roles and emits their stored values', () => {
        const onChange = vi.fn();
        render(<RoleSelect value={[]} onChange={onChange} />);
        expect(screen.getAllByRole('button')).toHaveLength(3);
        expect(screen.queryByRole('button', { name: /Gerente|Suporte/ })).toBeNull();
        for (const [label, role] of [['Administrador', 'admin'], ['Vendedor', 'vendedor'], ['Operações', 'operacoes']]) {
            fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
            expect(onChange).toHaveBeenLastCalledWith([role]);
        }
    });
});
