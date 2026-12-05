import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: {
            '@crm/back': resolve(__dirname, '../back/src'),
            '@': resolve(__dirname, 'src'),
        },
    },
    test: {
        include: ['test/**/*.test.{ts,tsx,mts}'],
    },
});
