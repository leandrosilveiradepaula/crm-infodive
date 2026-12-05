import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    globalIgnores([
        '.next/**',
        'out/**',
        'build/**',
        'next-env.d.ts',
        'test/visual/dist/**',
    ]),
    {
        files: [
            'src/components/**/*.ts',
            'src/components/**/*.tsx',
            'src/hooks/**/*.ts',
            'src/hooks/**/*.tsx',
            'src/api-clients/**/*.ts',
            'src/utils/**/*.ts',
            'src/app/**/*client*.tsx',
            'src/app/**/ticket-details.tsx',
            'src/app/login/page.tsx',
        ],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: [
                                '@crm/back/services/*',
                                '@crm/back/lib/*',
                                '@crm/back/api/*',
                                '@crm/back/pdf/*',
                                '@supabase/supabase-js',
                                '@supabase/ssr',
                                '@/services/*',
                            ],
                            message: 'Client UI code must only import @crm/back/contracts/* or @/api-clients/*.',
                        },
                    ],
                },
            ],
        },
    },
]);

export default eslintConfig;
