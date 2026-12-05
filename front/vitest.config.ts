import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            '@crm/back': resolve(__dirname, '../back/src'),
            '@': resolve(__dirname, 'src'),
        },
    },
    test: {
        include: ['test/**/*.test.{ts,tsx,mts}'],
        setupFiles: ['./test/setup.ts'],
        environmentMatchGlobs: [
            ['test/**/*.test.tsx', 'jsdom'],
            ['test/ui/**', 'jsdom'],
        ],
    },
});
