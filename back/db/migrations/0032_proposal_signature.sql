CREATE TABLE "proposal_signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"signer_name" text NOT NULL,
	"signer_email" text NOT NULL,
	"signer_company" text,
	"signer_title" text,
	"signer_ip" text,
	"user_agent" text NOT NULL,
	"signature_type" text NOT NULL,
	"signature_image" "bytea" NOT NULL,
	"signature_content_type" text NOT NULL,
	"document_hash" text NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_signatures_proposal_unique" UNIQUE("proposal_id"),
	CONSTRAINT "proposal_signatures_signer_check" CHECK (length(btrim("proposal_signatures"."signer_name")) BETWEEN 1 AND 250
        AND length("proposal_signatures"."signer_email") BETWEEN 3 AND 320
        AND coalesce(length("proposal_signatures"."signer_company"), 0) <= 500 AND coalesce(length("proposal_signatures"."signer_title"), 0) <= 250
        AND coalesce(length("proposal_signatures"."signer_ip"), 0) <= 45 AND length("proposal_signatures"."user_agent") <= 1000),
	CONSTRAINT "proposal_signatures_type_check" CHECK ("proposal_signatures"."signature_type" IN ('draw','type','upload')),
	CONSTRAINT "proposal_signatures_image_check" CHECK (octet_length("proposal_signatures"."signature_image") BETWEEN 1 AND 512000 AND CASE "proposal_signatures"."signature_content_type"
        WHEN 'image/png' THEN substring("proposal_signatures"."signature_image" from 1 for 8) = '\x89504e470d0a1a0a'::bytea
        WHEN 'image/jpeg' THEN substring("proposal_signatures"."signature_image" from 1 for 3) = '\xffd8ff'::bytea
        WHEN 'image/webp' THEN substring("proposal_signatures"."signature_image" from 1 for 4) = '\x52494646'::bytea
            AND substring("proposal_signatures"."signature_image" from 9 for 4) = '\x57454250'::bytea
        ELSE false END),
	CONSTRAINT "proposal_signatures_hash_check" CHECK ("proposal_signatures"."document_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "proposal_signatures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT "deals_closing_check";--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "closing_evidence_proposal_id" uuid;--> statement-breakpoint
ALTER TABLE "proposal_signatures" ADD CONSTRAINT "proposal_signatures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_signatures" ADD CONSTRAINT "proposal_signatures_proposal_fk" FOREIGN KEY ("organization_id","proposal_id") REFERENCES "public"."proposals"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_closing_evidence_proposal_fk" FOREIGN KEY ("organization_id","closing_evidence_proposal_id") REFERENCES "public"."proposals"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_closing_check" CHECK (("deals"."billing_type" IS NULL) = (num_nonnulls("deals"."closing_evidence_file_id", "deals"."closing_evidence_proposal_id") = 0)
            AND num_nonnulls("deals"."closing_evidence_file_id", "deals"."closing_evidence_proposal_id") <= 1
            AND ("deals"."billing_type" IS NULL OR "deals"."stage" = 'won'));--> statement-breakpoint
CREATE POLICY "audit_events_public_link_signature_insert" ON "audit_events" AS PERMISSIVE FOR INSERT TO "crm_migrator" WITH CHECK (action = 'proposal.signed' AND entity = 'proposals' AND EXISTS (
        SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '') AND link.proposal_id = audit_events.entity_id
          AND link.organization_id = audit_events.organization_id AND link.created_by = audit_events.actor_id));--> statement-breakpoint
CREATE POLICY "proposals_public_signed" ON "proposals" AS PERMISSIVE FOR UPDATE TO "crm_migrator" USING (status IN ('sent','viewed') AND allow_signature AND EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id)) WITH CHECK (status = 'signed' AND signed_source = 'public_link' AND accepted_by IS NULL AND EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id));--> statement-breakpoint
CREATE POLICY "proposal_signatures_read" ON "proposal_signatures" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("proposal_signatures"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.proposals proposal WHERE proposal.id = "proposal_signatures"."proposal_id" AND proposal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "proposal_signatures_public_insert" ON "proposal_signatures" AS PERMISSIVE FOR INSERT TO "crm_migrator" WITH CHECK (EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposal_signatures.proposal_id AND link.version = proposal_signatures.version
    AND link.organization_id = proposal_signatures.organization_id));--> statement-breakpoint
CREATE POLICY "proposal_signatures_public_read" ON "proposal_signatures" AS PERMISSIVE FOR SELECT TO "crm_migrator" USING (EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = NULLIF(current_setting('app.public_link_hash', true), '')
    AND link.proposal_id = proposal_signatures.proposal_id AND link.version = proposal_signatures.version
    AND link.organization_id = proposal_signatures.organization_id));--> statement-breakpoint
ALTER POLICY "deals_commercial_update" ON "deals" TO crm_app USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))) WITH CHECK ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) AND EXISTS (SELECT 1 FROM public.profiles owner WHERE owner.id = "deals"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)
        AND ("deals"."account_id" IS NULL OR EXISTS (SELECT 1 FROM public.accounts account WHERE account.id = "deals"."account_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)) AND ("deals"."stage" <> 'won' OR num_nonnulls("deals"."closing_evidence_file_id", "deals"."closing_evidence_proposal_id") = 1));--> statement-breakpoint
ALTER POLICY "rate_limit_counters_public_link_insert" ON "rate_limit_counters" TO crm_migrator WITH CHECK (scope IN ('proposal_link','signature') AND key_hash = NULLIF(current_setting('app.public_link_hash', true), ''));--> statement-breakpoint
ALTER POLICY "rate_limit_counters_public_link_update" ON "rate_limit_counters" TO crm_migrator USING (scope IN ('proposal_link','signature') AND key_hash = NULLIF(current_setting('app.public_link_hash', true), '')) WITH CHECK (scope IN ('proposal_link','signature') AND key_hash = NULLIF(current_setting('app.public_link_hash', true), ''));--> statement-breakpoint
ALTER POLICY "rate_limit_counters_public_link_read" ON "rate_limit_counters" TO crm_migrator USING (scope IN ('proposal_link','signature') AND key_hash = NULLIF(current_setting('app.public_link_hash', true), ''));
--> statement-breakpoint
ALTER TABLE public.proposal_signatures FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.proposal_signatures FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
-- The application only reads: a signature is written by the public link function.
GRANT SELECT ON public.proposal_signatures TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.proposal_signatures TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.proposal_signatures TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER proposal_signatures_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.proposal_signatures
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
GRANT UPDATE (closing_evidence_proposal_id) ON TABLE public.deals TO crm_app;
--> statement-breakpoint
-- AD-5 / AD-12 / AD-18 / NFR-20: the only write of crm_public. SECURITY DEFINER, owned
-- by crm_migrator, fixed search_path; `app.public_link_hash` unlocks the owner policies
-- for this link only. It answers instead of raising, so the attempt count (NFR-3:
-- 5 per hour per token) is committed. The signature and the document hash are written
-- with the status change, which only happens while the Proposal is still released:
-- a concurrent rejection or new version makes it answer `conflict`.
CREATE FUNCTION public.sign_proposal_link(p_token text, p_signature jsonb, p_image bytea)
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
    v_signature public.proposal_signatures%ROWTYPE;
    v_previous text;
    v_document_hash text;
    v_name text := btrim(coalesce(p_signature ->> 'signer_name', ''));
    v_email text := btrim(coalesce(p_signature ->> 'signer_email', ''));
    v_company text := nullif(btrim(coalesce(p_signature ->> 'signer_company', '')), '');
    v_title text := nullif(btrim(coalesce(p_signature ->> 'signer_title', '')), '');
    v_method text := coalesce(p_signature ->> 'signature_type', '');
    v_declared text := coalesce(p_signature ->> 'content_type', '');
    v_detected text;
    v_now timestamptz := statement_timestamp();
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

    v_window := date_bin(interval '1 hour', v_now, '1970-01-01'::timestamptz);
    INSERT INTO public.rate_limit_counters AS counter (scope, key_hash, window_start, request_count, expires_at)
    VALUES ('signature', v_hash, v_window, 1, v_window + interval '24 hours')
    ON CONFLICT (scope, key_hash, window_start) DO UPDATE
    SET request_count = LEAST(counter.request_count + 1, 6), updated_at = v_now
    RETURNING counter.request_count INTO v_count;
    IF v_count > 5 THEN
        PERFORM set_config('app.public_link_hash', '', true);
        RETURN jsonb_build_object('outcome', 'rate_limited');
    END IF;

    IF v_link.expires_at <= v_now THEN
        PERFORM set_config('app.public_link_hash', '', true);
        RETURN jsonb_build_object('outcome', 'not_found');
    END IF;

    -- The type is read from the bytes; the declared one must agree.
    v_detected := CASE
        WHEN substring(p_image from 1 for 8) = '\x89504e470d0a1a0a'::bytea THEN 'image/png'
        WHEN substring(p_image from 1 for 3) = '\xffd8ff'::bytea THEN 'image/jpeg'
        WHEN substring(p_image from 1 for 4) = '\x52494646'::bytea
            AND substring(p_image from 9 for 4) = '\x57454250'::bytea THEN 'image/webp'
    END;
    IF length(v_name) NOT BETWEEN 1 AND 250
        OR length(v_email) > 320 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR coalesce(length(v_company), 0) > 500 OR coalesce(length(v_title), 0) > 250
        OR v_method NOT IN ('draw', 'type', 'upload')
        OR p_image IS NULL OR octet_length(p_image) > 512000
        OR v_detected IS NULL OR v_detected <> v_declared THEN
        PERFORM set_config('app.public_link_hash', '', true);
        RETURN jsonb_build_object('outcome', 'invalid');
    END IF;

    SELECT proposal.status INTO v_previous FROM public.proposals AS proposal
    WHERE proposal.id = v_link.proposal_id AND proposal.organization_id = v_link.organization_id;

    -- The row lock serializes this with another signature, a rejection or a new version.
    UPDATE public.proposals AS proposal
    SET status = 'signed', signed_at = v_now, signed_source = 'public_link', allow_signature = false,
        revision = proposal.revision + 1, updated_at = v_now
    WHERE proposal.id = v_link.proposal_id AND proposal.organization_id = v_link.organization_id
      AND proposal.current_version = v_link.version AND proposal.status IN ('sent', 'viewed') AND proposal.allow_signature;
    IF NOT FOUND THEN
        -- Signing again answers with the signature already kept, without a second one.
        SELECT signature.* INTO v_signature FROM public.proposal_signatures AS signature
        WHERE signature.proposal_id = v_link.proposal_id AND signature.organization_id = v_link.organization_id
          AND signature.version = v_link.version;
        PERFORM set_config('app.public_link_hash', '', true);
        IF v_signature.id IS NULL THEN
            RETURN jsonb_build_object('outcome', 'conflict');
        END IF;
        RETURN jsonb_build_object('outcome', 'ok', 'replayed', true,
            'signed_at', v_signature.signed_at, 'document_hash', v_signature.document_hash);
    END IF;

    SELECT encode(sha256(convert_to(jsonb_build_object(
        'number', proposal.number, 'version', version.version, 'title', version.title, 'deal_title', version.deal_title,
        'customer_name', version.customer_name, 'content', version.content, 'items', version.items,
        'distributors', version.distributors, 'brand', version.brand, 'total', version.total::text,
        'currency', version.currency)::text, 'UTF8')), 'hex')
    INTO v_document_hash
    FROM public.proposals AS proposal
    JOIN public.proposal_versions AS version ON version.proposal_id = proposal.id AND version.version = proposal.current_version
    WHERE proposal.id = v_link.proposal_id AND proposal.organization_id = v_link.organization_id;

    INSERT INTO public.proposal_signatures (organization_id, proposal_id, version, signer_name, signer_email,
        signer_company, signer_title, signer_ip, user_agent, signature_type, signature_image,
        signature_content_type, document_hash, signed_at)
    VALUES (v_link.organization_id, v_link.proposal_id, v_link.version, v_name, v_email, v_company, v_title,
        left(nullif(p_signature ->> 'signer_ip', ''), 45), left(coalesce(p_signature ->> 'user_agent', ''), 1000),
        v_method, p_image, v_detected, v_document_hash, v_now);

    -- No personal data in the audit trail: it stays in the signature row.
    INSERT INTO public.audit_events (organization_id, actor_id, action, entity, entity_id, "before", "after")
    VALUES (v_link.organization_id, v_link.created_by, 'proposal.signed', 'proposals', v_link.proposal_id,
        jsonb_build_object('status', v_previous),
        '{"status":"signed","signed_source":"public_link","via":"public_link"}'::jsonb);

    PERFORM set_config('app.public_link_hash', '', true);
    RETURN jsonb_build_object('outcome', 'ok', 'replayed', false, 'signed_at', v_now, 'document_hash', v_document_hash);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.sign_proposal_link(text, jsonb, bytea) FROM PUBLIC, crm_app, crm_ops, crm_backup;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.sign_proposal_link(text, jsonb, bytea) TO crm_public;
