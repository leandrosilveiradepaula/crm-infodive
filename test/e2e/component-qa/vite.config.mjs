import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('.', import.meta.url));
const repository = path.resolve(fixture, '../../..');
const frontDir = path.join(repository, 'front');

export default defineConfig({
    root: fixture,
    resolve: {
        alias: [
            {
                find: '@/api-clients/activities',
                replacement: path.join(fixture, 'stub-activities-actions.ts'),
            },
            { find: '@/api-clients/seller-goals', replacement: path.join(fixture, 'stub-seller-goals-actions.ts') },
            { find: '@/hooks/usePermissions', replacement: path.join(fixture, 'stub-permissions.ts') },
            { find: '@/api-clients/automations', replacement: path.join(fixture, 'stub-automations-actions.ts') },
            { find: 'next/navigation', replacement: path.join(fixture, 'stub-next-navigation.ts') },
            { find: /^@crm\/back\//, replacement: path.join(repository, 'back/src') + '/' },
            { find: /^@\//, replacement: path.join(frontDir, 'src') + '/' },
        ],
    },
    css: { postcss: frontDir },
    server: {
        host: '127.0.0.1',
        port: 4178,
        strictPort: true,
        fs: { allow: [repository] },
    },
});
