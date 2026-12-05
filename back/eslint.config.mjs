import tseslint from 'typescript-eslint';

export default tseslint.config(
    {
        ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'supabase/**'],
    },
    ...tseslint.configs.recommended,
    {
        files: ['src/**/*.ts', 'src/**/*.tsx'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['next', 'next/*', '../../front/*', '../front/*', '@/components/*', '@/hooks/*', '@/app/*'],
                            message: 'back/ must remain framework-free and decoupled from front/.',
                        },
                    ],
                },
            ],
        },
    },
);
