import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const frontDir = resolve(__dirname, '../..');
const repoRoot = resolve(frontDir, '..');

export default defineConfig({
    root: frontDir,
    resolve: {
        alias: [
            { find: '@/hooks/useAuth', replacement: resolve(__dirname, 'stubs/useAuth.ts') },
            { find: '@/components/providers/ThemeProvider', replacement: resolve(__dirname, 'stubs/themeProvider.tsx') },
            { find: '@/components/ai/AiAssistant', replacement: resolve(__dirname, 'stubs/aiAssistant.tsx') },
            { find: 'next/link', replacement: resolve(__dirname, 'stubs/link.tsx') },
            { find: 'next/navigation', replacement: resolve(__dirname, 'stubs/navigation.ts') },
            { find: '@crm/back', replacement: resolve(repoRoot, 'back/src') },
            { find: '@', replacement: resolve(frontDir, 'src') },
        ],
    },
    css: { postcss: frontDir },
    server: { fs: { allow: [repoRoot], strict: false } },
});
