CREATE TABLE "opportunity_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"deal_id" uuid NOT NULL,
	"parent_id" uuid,
	"distributor_id" uuid,
	"name" text NOT NULL,
	"quantity" integer NOT NULL,
	"pricing_model" text NOT NULL,
	"is_optional" boolean NOT NULL,
	"is_bid" boolean NOT NULL,
	"cost_currency" text NOT NULL,
	"present_in_usd" boolean NOT NULL,
	"cost" numeric(14, 2),
	"usd_cost" numeric(14, 2),
	"exchange_rate" numeric(12, 6),
	"margin_bps" integer,
	"explicit_price" numeric(14, 2),
	"effective_cost" numeric(14, 2) NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunity_items_org_deal_id_unique" UNIQUE("organization_id","deal_id","id"),
	CONSTRAINT "opportunity_items_name_check" CHECK (length(btrim("opportunity_items"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "opportunity_items_quantity_check" CHECK ("opportunity_items"."quantity" BETWEEN 1 AND 100000),
	CONSTRAINT "opportunity_items_recurrence_check" CHECK ("opportunity_items"."pricing_model" IN ('one_time', 'monthly', 'annual')),
	CONSTRAINT "opportunity_items_price_input_check" CHECK (("opportunity_items"."margin_bps" IS NULL AND "opportunity_items"."explicit_price" IS NOT NULL)
            OR ("opportunity_items"."margin_bps" BETWEEN -1000000 AND 9999 AND "opportunity_items"."explicit_price" IS NULL AND "opportunity_items"."margin_bps" IS NOT NULL)),
	CONSTRAINT "opportunity_items_numeric_check" CHECK ("opportunity_items"."cost" >= 0 AND "opportunity_items"."usd_cost" >= 0 AND "opportunity_items"."explicit_price" >= 0
            AND "opportunity_items"."effective_cost" >= 0 AND "opportunity_items"."unit_price" >= 0 AND "opportunity_items"."exchange_rate" > 0),
	CONSTRAINT "opportunity_items_currency_check" CHECK ("opportunity_items"."cost_currency" IN ('BRL', 'USD')),
	CONSTRAINT "opportunity_items_usd_presentation_check" CHECK (NOT "opportunity_items"."present_in_usd" OR ("opportunity_items"."cost_currency" = 'USD' AND "opportunity_items"."exchange_rate" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "opportunity_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD CONSTRAINT "opportunity_items_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD CONSTRAINT "opportunity_items_distributor_id_accounts_id_fk" FOREIGN KEY ("distributor_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD CONSTRAINT "opportunity_items_parent_fk" FOREIGN KEY ("organization_id","deal_id","parent_id") REFERENCES "public"."opportunity_items"("organization_id","deal_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "opportunity_items_parent_idx" ON "opportunity_items" USING btree ("organization_id","deal_id","parent_id");--> statement-breakpoint
CREATE INDEX "opportunity_items_distributor_idx" ON "opportunity_items" USING btree ("distributor_id");--> statement-breakpoint
CREATE POLICY "opportunity_items_read" ON "opportunity_items" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("opportunity_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        WHERE deal.id = "opportunity_items"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "opportunity_items_insert" ON "opportunity_items" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("opportunity_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        JOIN public.profiles profile ON profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        WHERE deal.id = "opportunity_items"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')
          AND profile.status = 'active' AND (profile.role = 'admin' OR (profile.role = 'vendedor' AND deal.owner_id = profile.id))) AND ("opportunity_items"."distributor_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = "opportunity_items"."distributor_id"
        AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND account.relationship_type = 'Distribuidor')));--> statement-breakpoint
CREATE POLICY "opportunity_items_update" ON "opportunity_items" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("opportunity_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        JOIN public.profiles profile ON profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        WHERE deal.id = "opportunity_items"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')
          AND profile.status = 'active' AND (profile.role = 'admin' OR (profile.role = 'vendedor' AND deal.owner_id = profile.id)))) WITH CHECK ("opportunity_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        JOIN public.profiles profile ON profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        WHERE deal.id = "opportunity_items"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')
          AND profile.status = 'active' AND (profile.role = 'admin' OR (profile.role = 'vendedor' AND deal.owner_id = profile.id))) AND ("opportunity_items"."distributor_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = "opportunity_items"."distributor_id"
        AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND account.relationship_type = 'Distribuidor')));--> statement-breakpoint
CREATE POLICY "opportunity_items_remove" ON "opportunity_items" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("opportunity_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        JOIN public.profiles profile ON profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        WHERE deal.id = "opportunity_items"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')
          AND profile.status = 'active' AND (profile.role = 'admin' OR (profile.role = 'vendedor' AND deal.owner_id = profile.id))));
--> statement-breakpoint
ALTER TABLE public.opportunity_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.opportunity_items FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.opportunity_items TO crm_app;
--> statement-breakpoint
GRANT INSERT (deal_id, parent_id, distributor_id, name, quantity, pricing_model, is_optional, is_bid, cost_currency, present_in_usd,
    cost, usd_cost, exchange_rate, margin_bps, explicit_price, effective_cost, unit_price) ON public.opportunity_items TO crm_app;
--> statement-breakpoint
GRANT UPDATE (parent_id, distributor_id, name, quantity, pricing_model, is_optional, is_bid, cost_currency, present_in_usd,
    cost, usd_cost, exchange_rate, margin_bps, explicit_price, effective_cost, unit_price, updated_at) ON public.opportunity_items TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_items TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.opportunity_items TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER opportunity_items_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.opportunity_items
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
