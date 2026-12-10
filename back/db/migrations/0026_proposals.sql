CREATE TABLE "proposal_number_counters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"year" integer NOT NULL,
	"last_number" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_number_counters_org_year_unique" UNIQUE("organization_id","year"),
	CONSTRAINT "proposal_number_counters_number_check" CHECK ("proposal_number_counters"."last_number" > 0)
);
--> statement-breakpoint
ALTER TABLE "proposal_number_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "proposal_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"deal_title" text NOT NULL,
	"customer_name" text NOT NULL,
	"content" jsonb NOT NULL,
	"items" jsonb NOT NULL,
	"distributors" jsonb NOT NULL,
	"brand" jsonb NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"created_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_versions_proposal_version_unique" UNIQUE("proposal_id","version"),
	CONSTRAINT "proposal_versions_version_check" CHECK ("proposal_versions"."version" > 0),
	CONSTRAINT "proposal_versions_total_check" CHECK ("proposal_versions"."total" >= 0),
	CONSTRAINT "proposal_versions_currency_check" CHECK ("proposal_versions"."currency" IN ('BRL','USD'))
);
--> statement-breakpoint
ALTER TABLE "proposal_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"deal_id" uuid NOT NULL,
	"number" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"allow_signature" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp with time zone,
	"viewed_at" timestamp with time zone,
	"signed_at" timestamp with time zone,
	"signed_source" text,
	"accepted_by" uuid,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposals_org_number_unique" UNIQUE("organization_id","number"),
	CONSTRAINT "proposals_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "proposals_status_check" CHECK ("proposals"."status" IN ('draft','sent','viewed','signed','rejected')),
	CONSTRAINT "proposals_version_check" CHECK ("proposals"."current_version" > 0 AND "proposals"."revision" > 0),
	CONSTRAINT "proposals_signature_check" CHECK (("proposals"."status" = 'signed') = ("proposals"."signed_at" IS NOT NULL AND "proposals"."signed_source" IS NOT NULL)),
	CONSTRAINT "proposals_signed_source_check" CHECK ("proposals"."signed_source" IN ('manual','public_link')),
	CONSTRAINT "proposals_manual_acceptance_check" CHECK (("proposals"."accepted_by" IS NOT NULL) = ("proposals"."signed_source" IS NOT DISTINCT FROM 'manual'))
);
--> statement-breakpoint
ALTER TABLE "proposals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proposal_number_counters" ADD CONSTRAINT "proposal_number_counters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_versions" ADD CONSTRAINT "proposal_versions_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_versions" ADD CONSTRAINT "proposal_versions_proposal_fk" FOREIGN KEY ("organization_id","proposal_id") REFERENCES "public"."proposals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_accepted_by_profiles_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proposals_org_deal_idx" ON "proposals" USING btree ("organization_id","deal_id");--> statement-breakpoint
CREATE POLICY "proposal_number_counters_read" ON "proposal_number_counters" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("proposal_number_counters"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor')));--> statement-breakpoint
CREATE POLICY "proposal_number_counters_insert" ON "proposal_number_counters" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("proposal_number_counters"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor')));--> statement-breakpoint
CREATE POLICY "proposal_number_counters_update" ON "proposal_number_counters" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("proposal_number_counters"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor'))) WITH CHECK ("proposal_number_counters"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor')));--> statement-breakpoint
CREATE POLICY "proposal_versions_read" ON "proposal_versions" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("proposal_versions"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
            SELECT 1 FROM public.proposals proposal WHERE proposal.id = "proposal_versions"."proposal_id" AND proposal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "proposal_versions_insert" ON "proposal_versions" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("proposal_versions"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "proposal_versions"."created_by" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor'))
            AND EXISTS (SELECT 1 FROM public.proposals proposal JOIN public.deals deal ON deal.id = proposal.deal_id
                WHERE proposal.id = "proposal_versions"."proposal_id" AND proposal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND proposal.status = 'draft'
                  AND proposal.current_version = "proposal_versions"."version" AND deal.stage IN ('qualification','proposal','negotiation')));--> statement-breakpoint
CREATE POLICY "proposals_read" ON "proposals" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("proposals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        WHERE deal.id = "proposals"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "proposals_insert" ON "proposals" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("proposals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor')) AND EXISTS (SELECT 1 FROM public.deals deal
        WHERE deal.id = "proposals"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')) AND "proposals"."status" = 'draft' AND "proposals"."created_by" = NULLIF(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "proposals_update" ON "proposals" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("proposals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor')) AND EXISTS (SELECT 1 FROM public.deals deal
        WHERE deal.id = "proposals"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')) AND "proposals"."status" <> 'signed') WITH CHECK ("proposals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role IN ('admin','vendedor')) AND EXISTS (SELECT 1 FROM public.deals deal
        WHERE deal.id = "proposals"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')) AND ("proposals"."accepted_by" IS NULL OR "proposals"."accepted_by" = NULLIF(current_setting('app.user_id', true), '')::uuid)
                AND "proposals"."signed_source" IS DISTINCT FROM 'public_link');--> statement-breakpoint
CREATE POLICY "proposals_remove" ON "proposals" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("proposals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND profile.status = 'active' AND profile.role = 'admin') AND "proposals"."status" = 'draft' AND "proposals"."sent_at" IS NULL);--> statement-breakpoint
ALTER TABLE public.proposals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.proposal_versions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.proposal_number_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.proposals, public.proposal_versions, public.proposal_number_counters FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.proposals TO crm_app;
--> statement-breakpoint
GRANT INSERT (deal_id, number),
    UPDATE (status, current_version, allow_signature, sent_at, signed_at, signed_source, accepted_by, revision, updated_at)
    ON public.proposals TO crm_app;
--> statement-breakpoint
GRANT SELECT ON public.proposal_versions TO crm_app;
--> statement-breakpoint
GRANT INSERT (proposal_id, version, title, deal_title, customer_name, content, items, distributors, brand, total, currency)
    ON public.proposal_versions TO crm_app;
--> statement-breakpoint
GRANT SELECT ON public.proposal_number_counters TO crm_app;
--> statement-breakpoint
GRANT INSERT (year, last_number), UPDATE (last_number, updated_at) ON public.proposal_number_counters TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.proposals, public.proposal_versions, public.proposal_number_counters TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.proposals, public.proposal_versions, public.proposal_number_counters TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER proposals_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.proposals
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER proposal_versions_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.proposal_versions
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER proposal_number_counters_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.proposal_number_counters
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
