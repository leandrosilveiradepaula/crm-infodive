import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cache = new Map<string, string>();

function getCandidateAssetDirs(): string[] {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const cwd = process.cwd();

    return [
        path.resolve(currentDir, '../../assets'),
        path.resolve(currentDir, '../back/assets'),
        path.resolve(currentDir, '../../public/assets'),
        path.resolve(currentDir, '../../../back/assets'),
        path.resolve(currentDir, '../../../public/assets'),
        path.resolve(cwd, 'assets'),
        path.resolve(cwd, 'back/assets'),
        path.resolve(cwd, 'public/assets'),
        path.resolve(cwd, '../back/assets'),
        path.resolve(cwd, '../public/assets'),
    ];
}

export function loadPdfAssetDataUri(filename: string, mimeType: string): string {
    const cached = cache.get(filename);
    if (cached) {
        return cached;
    }

    for (const dir of getCandidateAssetDirs()) {
        const candidatePath = path.join(dir, filename);
        if (existsSync(candidatePath)) {
            const base64 = readFileSync(candidatePath).toString('base64');
            const dataUri = `data:${mimeType};base64,${base64}`;
            cache.set(filename, dataUri);
            return dataUri;
        }
    }

    throw new Error(`PDF asset not found: ${filename}`);
}

export function getLogoBase64(): string {
    return loadPdfAssetDataUri('logo-infodive.png', 'image/png');
}

export function getDatacenterBase64(): string {
    return loadPdfAssetDataUri('datacenter-corridor.jpg', 'image/jpeg');
}

export function getHandshakeBase64(): string {
    return loadPdfAssetDataUri('digital-handshake.jpg', 'image/jpeg');
}
