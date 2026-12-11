CREATE TABLE "proposal_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"token_hash" text NOT NULL,
	"delivery_forecast" date,
	"expires_at" timestamp with time zone DEFAULT now() + interval '30 days' NOT NULL,
	"created_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_links_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "proposal_links_hash_check" CHECK ("proposal_links"."token_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "proposal_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proposal_links" ADD CONSTRAINT "proposal_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_links" ADD CONSTRAINT "proposal_links_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_links" ADD CONSTRAINT "proposal_links_proposal_fk" FOREIGN KEY ("organization_id","proposal_id") REFERENCES "public"."proposals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proposal_links_org_proposal_idx" ON "proposal_links" USING btree ("organization_id","proposal_id");--> statement-breakpoint
CREATE POLICY "audit_events_public_link_insert" ON "audit_events" AS PERMISSIVE FOR INSERT TO "crm_migrator" WITH CHECK (action = 'proposal.viewed' AND entity = 'proposals' AND EXISTS (
        SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '') AND link.proposal_id = audit_events.entity_id
          AND link.organization_id = audit_events.organization_id AND link.created_by = audit_events.actor_id));--> statement-breakpoint
CREATE POLICY "deals_public_read" ON "deals" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (EXISTS (SELECT 1 FROM public.proposals proposal
        JOIN public.proposal_links link ON link.proposal_id = proposal.id AND link.organization_id = proposal.organization_id
        WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '') AND proposal.deal_id = deals.id AND proposal.organization_id = deals.organization_id));--> statement-breakpoint
CREATE POLICY "proposal_versions_public_read" ON "proposal_versions" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
        AND link.proposal_id = proposal_versions.proposal_id AND link.version = proposal_versions.version
        AND link.organization_id = proposal_versions.organization_id));--> statement-breakpoint
CREATE POLICY "proposals_public_viewed" ON "proposals" AS PERMISSIVE FOR UPDATE TO "crm_migrator" USING (status = 'sent' AND EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id)) WITH CHECK (status = 'viewed' AND EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id));--> statement-breakpoint
CREATE POLICY "proposals_public_read" ON "proposals" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id));--> statement-breakpoint
CREATE POLICY "rate_limit_counters_public_link_insert" ON "rate_limit_counters" AS PERMISSIVE FOR INSERT TO "crm_migrator" WITH CHECK (scope = 'proposal_link' AND key_hash = NULLIF(current_setting('app.public_link_hash', true), ''));--> statement-breakpoint
CREATE POLICY "rate_limit_counters_public_link_update" ON "rate_limit_counters" AS PERMISSIVE FOR UPDATE TO "crm_migrator" USING (scope = 'proposal_link' AND key_hash = NULLIF(current_setting('app.public_link_hash', true), '')) WITH CHECK (scope = 'proposal_link' AND key_hash = NULLIF(current_setting('app.public_link_hash', true), ''));--> statement-breakpoint
CREATE POLICY "rate_limit_counters_public_link_read" ON "rate_limit_counters" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (scope = 'proposal_link' AND key_hash = NULLIF(current_setting('app.public_link_hash', true), ''));--> statement-breakpoint
CREATE POLICY "stored_files_public_logo_read" ON "stored_files" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (entity_type = 'organization' AND status = 'active' AND EXISTS (
        SELECT 1 FROM public.proposal_versions version
        JOIN public.proposal_links link ON link.proposal_id = version.proposal_id AND link.version = version.version
        WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '') AND version.organization_id = stored_files.organization_id
          AND version.brand ->> 'logo_file_id' = stored_files.id::text));--> statement-breakpoint
CREATE POLICY "proposal_links_read" ON "proposal_links" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("proposal_links"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
            SELECT 1 FROM public.proposals proposal WHERE proposal.id = "proposal_links"."proposal_id" AND proposal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "proposal_links_insert" ON "proposal_links" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("proposal_links"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "proposal_links"."created_by" = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor'))
            AND EXISTS (SELECT 1 FROM public.proposals proposal WHERE proposal.id = "proposal_links"."proposal_id"
                AND proposal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND proposal.current_version = "proposal_links"."version"
                AND proposal.status IN ('sent','viewed','signed')));--> statement-breakpoint
CREATE POLICY "proposal_links_public_read" ON "proposal_links" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (token_hash = NULLIF(current_setting('app.public_link_hash', true), ''));
--> statement-breakpoint
ALTER TABLE public.proposal_links FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.proposal_links FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.proposal_links TO crm_app;
--> statement-breakpoint
GRANT INSERT (proposal_id, version, token_hash, delivery_forecast) ON public.proposal_links TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.proposal_links TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.proposal_links TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER proposal_links_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.proposal_links
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
-- AD-5 / AD-12 / NFR-20: the only door of crm_public to the data. SECURITY DEFINER,
-- owned by crm_migrator, fixed search_path. The token is hashed here, so a leaked
-- hash does not open a link. `app.public_link_hash` unlocks the owner policies above
-- for this link only and is cleared before returning.
-- The access limit (NFR-3: 60 per hour per token) is counted here because crm_public
-- has no table access; it answers instead of raising so the count is committed.
CREATE FUNCTION public.read_proposal_link(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hash text;
    v_window timestamptz;
    v_count integer;
    v_link public.proposal_links%ROWTYPE;
    v_result jsonb;
BEGIN
    IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
        RETURN jsonb_build_object('outcome', 'not_found');
    END IF;
    v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
    PERFORM set_config('app.public_link_hash', v_hash, true);

    -- Only an issued link is counted: made-up tokens never write a row.
    SELECT link.* INTO v_link FROM public.proposal_links AS link WHERE link.token_hash = v_hash;
    IF NOT FOUND THEN
        PERFORM set_config('app.public_link_hash', '', true);
        RETURN jsonb_build_object('outcome', 'not_found');
    END IF;

    v_window := date_bin(interval '1 hour', statement_timestamp(), '1970-01-01'::timestamptz);
    INSERT INTO public.rate_limit_counters AS counter (scope, key_hash, window_start, request_count, expires_at)
    VALUES ('proposal_link', v_hash, v_window, 1, v_window + interval '24 hours')
    ON CONFLICT (scope, key_hash, window_start) DO UPDATE
    SET request_count = LEAST(counter.request_count + 1, 61), updated_at = statement_timestamp()
    RETURNING counter.request_count INTO v_count;
    IF v_count > 60 THEN
        PERFORM set_config('app.public_link_hash', '', true);
        RETURN jsonb_build_object('outcome', 'rate_limited');
    END IF;

    IF v_link.expires_at <= statement_timestamp() THEN
        PERFORM set_config('app.public_link_hash', '', true);
        RETURN jsonb_build_object('outcome', 'not_found');
    END IF;

    WITH viewed AS (
        UPDATE public.proposals AS proposal
        SET status = 'viewed', viewed_at = statement_timestamp(), updated_at = statement_timestamp()
        WHERE proposal.id = v_link.proposal_id AND proposal.organization_id = v_link.organization_id
          AND proposal.current_version = v_link.version AND proposal.status = 'sent'
        RETURNING proposal.id
    )
    INSERT INTO public.audit_events (organization_id, actor_id, action, entity, entity_id, "before", "after")
    SELECT v_link.organization_id, v_link.created_by, 'proposal.viewed', 'proposals', viewed.id,
        '{"status":"sent"}'::jsonb, '{"status":"viewed","via":"public_link"}'::jsonb
    FROM viewed;

    -- A new version, a rejection or a return to draft closes the link.
    SELECT jsonb_build_object(
        'number', proposal.number, 'status', proposal.status, 'allow_signature', proposal.allow_signature,
        'signed_at', proposal.signed_at, 'expires_at', v_link.expires_at, 'delivery_forecast', v_link.delivery_forecast,
        'version', version.version, 'title', version.title, 'deal_title', version.deal_title,
        'customer_name', version.customer_name, 'content', version.content, 'items', version.items,
        'distributors', version.distributors, 'total', version.total::text, 'currency', version.currency,
        'created_at', version.created_at,
        'brand', jsonb_build_object('name', version.brand -> 'name', 'cnpj', version.brand -> 'cnpj',
            'primary_color', version.brand -> 'primary_color', 'secondary_color', version.brand -> 'secondary_color'),
        'owner', jsonb_build_object('name', seller.name, 'email', seller.email),
        'logo', (SELECT jsonb_build_object('object_key', file.object_key, 'content_type', file.content_type)
            FROM public.stored_files AS file
            WHERE file.id::text = version.brand ->> 'logo_file_id' AND file.organization_id = proposal.organization_id
              AND file.entity_type = 'organization' AND file.status = 'active')
    ) INTO v_result
    FROM public.proposals AS proposal
    JOIN public.proposal_versions AS version ON version.proposal_id = proposal.id AND version.version = proposal.current_version
    JOIN public.deals AS deal ON deal.id = proposal.deal_id AND deal.organization_id = proposal.organization_id
    JOIN public.profiles AS seller ON seller.id = deal.owner_id AND seller.organization_id = proposal.organization_id
    WHERE proposal.id = v_link.proposal_id AND proposal.organization_id = v_link.organization_id
      AND proposal.current_version = v_link.version AND proposal.status IN ('sent', 'viewed', 'signed');

    PERFORM set_config('app.public_link_hash', '', true);
    IF v_result IS NULL THEN
        RETURN jsonb_build_object('outcome', 'not_found');
    END IF;
    RETURN jsonb_build_object('outcome', 'ok', 'proposal', v_result);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.read_proposal_link(text) FROM PUBLIC, crm_app, crm_ops, crm_backup;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.read_proposal_link(text) TO crm_public;
