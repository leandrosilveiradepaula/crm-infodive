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
    {
        // AD-1: domain/ é camada pura (sem I/O, banco, repositories, Next ou React).
        files: ['src/domain/**/*.ts', 'src/domain/**/*.tsx'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            regex: '(?:^|/)repositories(?:/|$)|(?:^|/)db(?:/|$)',
                            message: 'back/src/domain/ não pode importar repositories nem a camada db (AD-1).',
                        },
                        {
                            group: [
                                'pg',
                                'pg/*',
                                'pg-*',
                                'drizzle-orm',
                                'drizzle-orm/*',
                                'drizzle-kit',
                                'drizzle-kit/*',
                                '@supabase/*',
                            ],
                            message: 'back/src/domain/ não pode importar drivers ou ORM de banco (AD-1).',
                        },
                        {
                            group: [
                                'next',
                                'next/*',
                                'react',
                                'react/*',
                                'react-dom',
                                'react-dom/*',
                                '../../front/*',
                                '../front/*',
                                '@/components/*',
                                '@/hooks/*',
                                '@/app/*',
                            ],
                            message: 'back/src/domain/ não pode importar Next, React nem código de front/ (AD-1).',
                        },
                    ],
                },
            ],
        },
    },
);
