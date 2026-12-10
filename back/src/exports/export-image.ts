import { logOperationalError } from '../lib/operational-telemetry';

export interface ExportImage {
    data: Buffer;
    type: 'png' | 'jpg';
}

/**
 * Bytes of a PNG or JPEG given as a data URI or as the bucket's short-lived URL.
 * A missing image never blocks the document.
 */
export async function loadExportImage(source: string | undefined): Promise<ExportImage | null> {
    if (!source) return null;
    try {
        const response = await fetch(source);
        if (!response.ok) throw new Error(`Image request failed with status ${response.status}`);
        const data = Buffer.from(await response.arrayBuffer());
        return { data, type: data[0] === 0x89 ? 'png' : 'jpg' };
    } catch (error) {
        logOperationalError('exports.image', error);
        return null;
    }
}
