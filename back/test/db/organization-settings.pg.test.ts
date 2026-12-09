import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { createSettingsApi } from '../../src/api/settings';
import { organizationSettingsInputSchema, type Organization } from '../../src/contracts/organization';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { listAuditEvents } from '../../src/repositories/audit-events-repository';
import type { BucketObjectHead, StorageBucketPort } from '../../src/repositories/storage-bucket-repository';
import { createOrganizationSettingsService } from '../../src/services/SettingsService';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const origin = 'https://settings.synthetic.invalid';

function editable(organization: Organization) {
    const { id, updated_at, ...fields } = organization;
    void id;
    void updated_at;
    return fields;
}

function request(op: string, args: unknown[] = [], requestOrigin = origin) {
    return new Request(`${origin}/api/crm/settings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: requestOrigin },
        body: JSON.stringify({ op, args }),
    });
}

describe.skipIf(!pgDsn)('organization settings, authorization and transactional audit (Story 4.5)', () => {
    const database = useFoundationDatabase();
    let actorDb: ReturnType<typeof createActorDatabase>;
    let admin: Actor;
    let seller: Actor;
    let operations: Actor;
    let otherAdmin: Actor;
    const org = randomUUID();
    const otherOrg = randomUUID();
    const objects = new Map<string, BucketObjectHead>();
    const bucket: StorageBucketPort = {
        createPresignedUploadUrl: vi.fn<StorageBucketPort['createPresignedUploadUrl']>(async (params) => ({
            url: `http://127.0.0.1:9000/synthetic/${params.objectKey}`, method: 'PUT', expiresInSeconds: 300,
            requiredHeaders: { 'content-type': params.contentType, 'content-length': String(params.sizeBytes) },
        })),
        createPresignedDownloadUrl: vi.fn<StorageBucketPort['createPresignedDownloadUrl']>(async (params) => ({
            url: `http://127.0.0.1:9000/synthetic/${params.objectKey}`, method: 'GET', expiresInSeconds: 300,
        })),
        headObject: async ({ objectKey }) => objects.get(objectKey) ?? null,
    };
    let service: ReturnType<typeof createOrganizationSettingsService>;

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', origin);
        actorDb = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(async () => { await actorDb.close(); vi.unstubAllEnvs(); });
        const ops = database.rolePool('crm_ops');
        try {
            await ops.query(`INSERT INTO public.organizations (id, name, slug)
                VALUES ($1, 'Synthetic Organization', $2), ($3, 'Other Synthetic Organization', $4)`,
            [org, `settings-${org}`, otherOrg, `settings-${otherOrg}`]);
            await ops.query(`INSERT INTO public.profiles (organization_id, name, email, role)
                VALUES ($1, 'Admin', 'settings-admin@synthetic.invalid', 'admin'),
                    ($1, 'Seller', 'settings-seller@synthetic.invalid', 'vendedor'),
                    ($1, 'Operations', 'settings-operations@synthetic.invalid', 'operacoes'),
                    ($2, 'Other Admin', 'settings-other@synthetic.invalid', 'admin')`, [org, otherOrg]);
        } finally { await ops.end(); }
        async function actor(email: string) {
            return actorDb.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
        }
        admin = await actor('settings-admin@synthetic.invalid');
        seller = await actor('settings-seller@synthetic.invalid');
        operations = await actor('settings-operations@synthetic.invalid');
        otherAdmin = await actor('settings-other@synthetic.invalid');
        service = createOrganizationSettingsService({ runWithActor: actorDb.withActor, bucket });
    });

    it('saves identity once, with one withActor transaction and one event containing before/after', async () => {
        let transactions = 0;
        const savingService = createOrganizationSettingsService({
            runWithActor: (actor, work) => { transactions += 1; return actorDb.withActor(actor, work); },
        });
        const input = organizationSettingsInputSchema.parse({
            name: 'Updated Synthetic Organization', revision: 0, support_email: 'brand@synthetic.invalid',
            primary_color: '#123456', secondary_color: '#654321', city: 'Cidade Sintética',
        });
        const result = await savingService.saveOrganization(admin, input);
        expect(transactions).toBe(1);
        expect(result).toMatchObject({ ...input, id: org, revision: 1 });
        const events = await actorDb.withActor(admin, listAuditEvents);
        const updates = events.filter((event) => event.action === 'organization.updated');
        expect(updates).toHaveLength(1);
        expect(updates[0]).toMatchObject({
            actor_id: admin.userId, organization_id: org, entity_id: org,
            before: { name: 'Synthetic Organization', revision: 0 }, after: { name: input.name, revision: 1 },
        });
        expect(await service.getOrganization(otherAdmin)).toMatchObject({ id: otherOrg, name: 'Other Synthetic Organization', revision: 0 });
        await expect(savingService.saveOrganization(admin, input)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
    });

    it('returns CRM_FORBIDDEN for both non-admin roles before updating or issuing upload URLs', async () => {
        const snapshot = await service.getOrganization(admin);
        const signedBefore = vi.mocked(bucket.createPresignedUploadUrl).mock.calls.length;
        for (const actor of [seller, operations]) {
            const handler = createSettingsApi({ requireActor: async () => actor, organizationService: service });
            for (const [op, args] of [
                ['saveOrgSettings', [editable(snapshot)]],
                ['requestLogoUpload', [{ file_name: 'logo.png', content_type: 'image/png', size_bytes: 4 }]],
            ] as const) {
                const response = await handler(request(op, [...args]));
                expect(response.status).toBe(403);
                expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
            }
            await expect(service.getOrganization(actor)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
            const changed = await actorDb.withActor(actor, (tx) => tx.execute(sql`
                UPDATE public.organizations SET name = 'Forbidden' WHERE id = ${org}::uuid RETURNING id`));
            expect(changed.rows).toEqual([]);
        }
        expect(bucket.createPresignedUploadUrl).toHaveBeenCalledTimes(signedBefore);
        expect(await service.getOrganization(admin)).toEqual(snapshot);
    });

    it('uploads through FileStorageService, rejects pending/foreign logos and applies a confirmed logo with the identity', async () => {
        const current = await service.getOrganization(admin);
        const upload = await service.requestLogoUpload(admin, { file_name: 'logo.png', content_type: 'image/png', size_bytes: 4 });
        expect(upload).toMatchObject({ method: 'PUT', expires_in_seconds: 300, file: {
            organization_id: org, entity_type: 'organization', entity_id: org, category: 'logo', status: 'pending',
        } });
        expect(upload.file.object_key.startsWith(`${org}/organization/${org}/`)).toBe(true);
        const input = { ...editable(current), name: 'Organization with logo', logo_file_id: upload.file.id };
        await expect(service.saveOrganization(admin, input)).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        await expect(service.confirmLogoUpload(admin, { file_id: upload.file.id })).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        expect(await service.getOrganization(admin)).toEqual(current);
        objects.set(upload.file.object_key, { contentType: 'image/png', sizeBytes: 4 });
        await service.confirmLogoUpload(admin, { file_id: upload.file.id });
        const saved = await service.saveOrganization(admin, input);
        expect(saved).toMatchObject({ name: input.name, logo_file_id: upload.file.id, revision: current.revision + 1 });
        expect(await service.getOrganizationLogo(admin)).toMatchObject({ file_id: upload.file.id, method: 'GET', expires_in_seconds: 300 });
        const foreign = await service.requestLogoUpload(otherAdmin, { file_name: 'other.png', content_type: 'image/png', size_bytes: 4 });
        await expect(service.saveOrganization(admin, { ...editable(saved), logo_file_id: foreign.file.id }))
            .rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        await expect(service.requestLogoUpload(admin, { file_name: 'script.svg', content_type: 'image/svg+xml', size_bytes: 4 }))
            .rejects.toMatchObject({ code: 'CRM_VALIDATION' });
    });

    it('rolls the organization update back if writing its audit event fails', async () => {
        const snapshot = await service.getOrganization(admin);
        const migrator = database.rolePool('crm_migrator');
        try {
            await migrator.query(`CREATE FUNCTION public.synthetic_reject_org_audit() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN IF NEW.action = 'organization.updated' THEN RAISE EXCEPTION 'SYNTHETIC_AUDIT_FAILURE'; END IF; RETURN NEW; END $$`);
            await migrator.query(`CREATE TRIGGER synthetic_reject_org_audit BEFORE INSERT ON public.audit_events
                FOR EACH ROW EXECUTE FUNCTION public.synthetic_reject_org_audit()`);
            await expect(service.saveOrganization(admin, { ...editable(snapshot), name: 'Must roll back' })).rejects.toThrow();
            expect(await service.getOrganization(admin)).toEqual(snapshot);
        } finally {
            await migrator.query('DROP TRIGGER IF EXISTS synthetic_reject_org_audit ON public.audit_events');
            await migrator.query('DROP FUNCTION IF EXISTS public.synthetic_reject_org_audit()');
            await migrator.end();
        }
    });

    it('projects only the confirmed login timestamp or null, independently of profile edits, within the actor organization', async () => {
        const login = '2026-12-01T12:00:00.000Z';
        const ops = database.rolePool('crm_ops');
        try {
            await ops.query('UPDATE public.profiles SET last_login_at = $1, updated_at = $2 WHERE id = $3',
                [login, '2026-12-08T18:00:00.000Z', seller.userId]);
            await ops.query(`INSERT INTO public.profiles (organization_id, name, email, role)
                VALUES ($1, 'Never Entered', 'settings-never@synthetic.invalid', 'vendedor')`, [org]);
            const handler = createSettingsApi({ requireActor: async () => admin, organizationService: service });
            const response = await handler(request('getOrganizationTeam'));
            expect(response.status).toBe(200);
            const team = await service.getOrganizationTeam(admin);
            expect(team.find((member) => member.id === seller.userId)?.lastLogin).toBe(login);
            expect(team.find((member) => member.name === 'Never Entered')?.lastLogin).toBeNull();
            expect(team.some((member) => member.id === otherAdmin.userId)).toBe(false);
            expect(team[0]).not.toHaveProperty('auth_user_id');
            await ops.query('UPDATE public.profiles SET updated_at = $1 WHERE id = $2',
                ['2026-12-09T20:00:00.000Z', seller.userId]);
            expect((await service.getOrganizationTeam(admin)).find((member) => member.id === seller.userId)?.lastLogin).toBe(login);
            for (const actor of [seller, operations]) {
                await expect(service.getOrganizationTeam(actor)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
            }
        } finally { await ops.end(); }
    });

    it('rejects untrusted actor fields and origins and fails closed without a new-DB session', async () => {
        const handler = createSettingsApi({ requireActor: async () => admin, organizationService: service });
        const current = await service.getOrganization(admin);
        const injected = await handler(request('saveOrgSettings', [{ ...editable(current), organization_id: otherOrg }]));
        expect(injected.status).toBe(400);
        const wrongOrigin = await handler(request('saveOrgSettings', [editable(current)], 'https://other.synthetic.invalid'));
        expect(wrongOrigin.status).toBe(403);
        expect(await wrongOrigin.json()).toMatchObject({ error: { code: 'CRM_FORBIDDEN_ORIGIN' } });
        const unauthenticated = await createSettingsApi()(request('getOrganization'));
        expect(unauthenticated.status).toBe(401);
        expect(await unauthenticated.json()).toMatchObject({ error: { code: 'CRM_UNAUTHENTICATED' } });
    });
});
