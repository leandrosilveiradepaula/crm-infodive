import {
    isUuid,
    requireServiceDeskActor,
    UUID,
    type AttachmentRequest,
} from './ServiceDeskShared';

const attachmentTypes: Record<string, string> = {
    'application/pdf': 'pdf',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'text/plain': 'txt',
};

const allowedAttachmentSize = 5 * 1024 * 1024;

function validateAttachmentRequest(input: AttachmentRequest) {
    if (
        !input ||
        !UUID.test(input.ticketId) ||
        typeof input.filename !== 'string' ||
        input.filename.trim().length < 1 ||
        input.filename.length > 255 ||
        !Number.isInteger(input.size) ||
        input.size < 1 ||
        input.size > allowedAttachmentSize ||
        typeof input.mimeType !== 'string' ||
        !Object.hasOwn(attachmentTypes, input.mimeType)
    ) {
        throw new Error('Invalid attachment');
    }
}

export async function listServiceDeskAttachments(ticketId: string) {
    if (!UUID.test(ticketId)) throw new Error('Invalid ticket');
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_list_attachments_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: ticketId,
    });
    if (error || !Array.isArray(data)) throw new Error('Attachments unavailable');
    return data as Array<{
        id: string;
        filename: string;
        mime_type: string;
        file_size: number;
        created_at: string;
    }>;
}

/** Issues a path-scoped signed upload URL and token only after CRM profile and
 * ticket authorization. File bytes go directly browser -> private CRM Storage.
 */
export async function requestServiceDeskAttachmentUpload(input: AttachmentRequest) {
    validateAttachmentRequest(input);
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data: allowed, error: permissionError } = await admin.rpc(
        'crm_sd_check_attachment_ticket_v1',
        {
            p_actor: userId,
            p_organization: organizationId,
            p_ticket: input.ticketId,
        }
    );
    if (permissionError || allowed !== true) throw new Error('Attachment forbidden');
    const path =
        'service-desk/' +
        organizationId +
        '/' +
        input.ticketId +
        '/' +
        crypto.randomUUID() +
        '.' +
        attachmentTypes[input.mimeType];
    const { data: uploadData, error } = await admin.storage
        .from('documents')
        .createSignedUploadUrl(path, { upsert: false });
    if (error || !uploadData?.token || !uploadData?.signedUrl) {
        throw new Error('Private upload authorization unavailable');
    }
    return { path, token: uploadData.token, signedUrl: uploadData.signedUrl };
}

/** Final registration requires a fresh CRM session, original ticket scope,
 * and independently inspected Storage bytes before the database is updated.
 */
export async function completeServiceDeskAttachmentUpload(input: AttachmentRequest & { path: string }) {
    validateAttachmentRequest(input);
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const prefix = 'service-desk/' + organizationId + '/' + input.ticketId + '/';
    const suffix = attachmentTypes[input.mimeType];
    const filename =
        typeof input.path === 'string' && input.path.startsWith(prefix)
            ? input.path.slice(prefix.length)
            : '';
    if (
        !new RegExp(
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.' + suffix + '$'
        ).test(filename)
    ) {
        throw new Error('Invalid attachment path');
    }
    const { data: allowed, error: permissionError } = await admin.rpc(
        'crm_sd_check_attachment_ticket_v1',
        {
            p_actor: userId,
            p_organization: organizationId,
            p_ticket: input.ticketId,
        }
    );
    if (permissionError || allowed !== true) throw new Error('Attachment forbidden');
    const { data: info, error: infoError } = await admin.storage.from('documents').info(input.path);
    if (
        infoError ||
        !info ||
        info.size !== input.size ||
        info.size > allowedAttachmentSize ||
        info.contentType !== input.mimeType
    ) {
        throw new Error('Uploaded attachment metadata mismatch');
    }
    const { data, error } = await admin.rpc('crm_sd_register_attachment_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.ticketId,
        p_object_key: input.path,
        p_filename: input.filename,
        p_mime: input.mimeType,
        p_size: input.size,
    });
    // Do NOT delete on DB failure: an idempotent retry must never destroy a
    // previously registered file. Orphan reconciliation is a separate concern.
    if (error || !isUuid(data?.id) || data.ticket_id !== input.ticketId) {
        throw new Error('Attachment registration failed');
    }
    return data as { id: string; ticket_id: string };
}

export async function getServiceDeskAttachmentUrl(attachmentId: string) {
    if (!UUID.test(attachmentId)) throw new Error('Invalid attachment ID');
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_attachment_path_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_attachment: attachmentId,
    });
    if (
        error ||
        typeof data?.object_key !== 'string' ||
        !data.object_key.startsWith('service-desk/' + organizationId + '/')
    ) {
        throw new Error('Attachment forbidden');
    }
    const { data: signed, error: signError } = await admin.storage
        .from('documents')
        .createSignedUrl(data.object_key, 60);
    if (signError || !signed?.signedUrl) throw new Error('Private download failed');
    return signed.signedUrl as string;
}
