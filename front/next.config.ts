import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    transpilePackages: ['@crm/back'],
    outputFileTracingRoot: path.join(__dirname, '..'),
    turbopack: {
        root: path.join(__dirname, '..'),
    },
    outputFileTracingIncludes: {
        '/api/proposals/export': ['../back/assets/**/*'],
        '/api/contracts/[id]/pdf': ['../back/assets/**/*'],
        '/api/crm/sales': ['../back/assets/templates/**/*'],
        '/api/crm/sales/ingram-order': ['../back/assets/templates/**/*'],
    },
};

export default nextConfig;
