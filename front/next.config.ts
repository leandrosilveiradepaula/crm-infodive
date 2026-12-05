import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    transpilePackages: ['@crm/back'],
    outputFileTracingRoot: path.join(__dirname, '..'),
    turbopack: {
        root: path.join(__dirname, '..'),
    },
    outputFileTracingIncludes: {
        '/api/proposals/generate-pdf': ['../back/assets/**/*'],
        '/api/contracts/[id]/pdf': ['../back/assets/**/*'],
    },
};

export default nextConfig;
