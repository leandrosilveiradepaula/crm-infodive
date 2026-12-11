import { describe, expect, it } from 'vitest';
import { suggestionSenders } from '../src/domain/contact-suggestion';

const sender = (email: string, name = 'Pessoa') => ({ email, name });

describe('remetentes que viram sugestão', () => {
    it('normaliza o endereço e fica com um remetente por endereço', () => {
        expect(suggestionSenders([sender(' ANA@Example.invalid ', ' Ana '), sender('ana@example.invalid', 'Outra Ana')], []))
            .toEqual([{ email: 'ana@example.invalid', name: 'Ana' }]);
    });

    it('usa o endereço quando não há nome e limita o nome ao tamanho de um Contato', () => {
        expect(suggestionSenders([sender('sem@example.invalid', '  '), sender('longo@example.invalid', 'a'.repeat(500))], []))
            .toEqual([
                { email: 'sem@example.invalid', name: 'sem@example.invalid' },
                { email: 'longo@example.invalid', name: 'a'.repeat(200) },
            ]);
    });

    it('descarta endereço que um Contato não aceitaria', () => {
        expect(suggestionSenders([sender(''), sender('sem-arroba'), sender('/O=EXCHANGE/CN=ALGUEM'), sender(`${'a'.repeat(320)}@example.invalid`)], []))
            .toEqual([]);
    });

    it('descarta a própria caixa, por qualquer endereço da conta conectada', () => {
        expect(suggestionSenders(
            [sender('eu@example.invalid'), sender('login@example.invalid'), sender('cliente@example.invalid', 'Cliente')],
            ['EU@example.invalid', 'login@example.invalid', null],
        )).toEqual([{ email: 'cliente@example.invalid', name: 'Cliente' }]);
    });
});
