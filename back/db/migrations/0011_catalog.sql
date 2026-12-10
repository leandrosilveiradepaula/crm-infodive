CREATE TABLE "cost_price_list_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"amount" numeric(14, 2),
	"disposition" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cost_price_list_items_batch_line_unique" UNIQUE("batch_id","line_no"),
	CONSTRAINT "cost_price_list_items_batch_product_unique" UNIQUE("batch_id","product_id"),
	CONSTRAINT "cost_price_list_items_amount_check" CHECK ("cost_price_list_items"."amount" IS NULL OR "cost_price_list_items"."amount" > 0),
	CONSTRAINT "cost_price_list_items_line_check" CHECK ("cost_price_list_items"."line_no" BETWEEN 1 AND 500),
	CONSTRAINT "cost_price_list_items_disposition_check" CHECK ("cost_price_list_items"."disposition" IN ('existing', 'create'))
);
--> statement-breakpoint
ALTER TABLE "cost_price_list_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cost_price_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"imported_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"content_hash" text NOT NULL,
	"name" text NOT NULL,
	"manufacturer" text NOT NULL,
	"file_name" text NOT NULL,
	"currency" text,
	"total_products" integer NOT NULL,
	"created_products" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cost_price_lists_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "cost_price_lists_org_hash_unique" UNIQUE("organization_id","content_hash"),
	CONSTRAINT "cost_price_lists_currency_check" CHECK ("cost_price_lists"."currency" IS NULL OR "cost_price_lists"."currency" IN ('BRL', 'USD')),
	CONSTRAINT "cost_price_lists_counts_check" CHECK ("cost_price_lists"."total_products" BETWEEN 1 AND 500 AND "cost_price_lists"."created_products" BETWEEN 0 AND "cost_price_lists"."total_products"),
	CONSTRAINT "cost_price_lists_hash_check" CHECK ("cost_price_lists"."content_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "cost_price_lists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"name" text NOT NULL,
	"sku" text NOT NULL,
	"brand" text NOT NULL,
	"category" text DEFAULT 'Hardware' NOT NULL,
	"subcategory" text,
	"description" text DEFAULT '' NOT NULL,
	"icon" text DEFAULT 'Server' NOT NULL,
	"show_sku_on_proposal" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "products_fields_check" CHECK (length(btrim("products"."name")) BETWEEN 1 AND 500 AND length(btrim("products"."sku")) BETWEEN 1 AND 300 AND length(btrim("products"."brand")) BETWEEN 1 AND 200 AND length(btrim("products"."category")) BETWEEN 1 AND 200)
);
--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cost_price_list_items" ADD CONSTRAINT "cost_price_list_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price_list_items" ADD CONSTRAINT "cost_price_list_items_organization_id_batch_id_cost_price_lists_organization_id_id_fk" FOREIGN KEY ("organization_id","batch_id") REFERENCES "public"."cost_price_lists"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price_list_items" ADD CONSTRAINT "cost_price_list_items_organization_id_product_id_products_organization_id_id_fk" FOREIGN KEY ("organization_id","product_id") REFERENCES "public"."products"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price_lists" ADD CONSTRAINT "cost_price_lists_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price_lists" ADD CONSTRAINT "cost_price_lists_imported_by_profiles_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cost_price_list_items_org_product_idx" ON "cost_price_list_items" USING btree ("organization_id","product_id","batch_id");--> statement-breakpoint
CREATE INDEX "cost_price_lists_org_created_idx" ON "cost_price_lists" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_org_sku_unique" ON "products" USING btree ("organization_id",lower("sku"));--> statement-breakpoint
CREATE INDEX "products_org_name_idx" ON "products" USING btree ("organization_id","name");--> statement-breakpoint
CREATE POLICY "cost_price_list_items_read" ON "cost_price_list_items" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("cost_price_list_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "cost_price_list_items_insert" ON "cost_price_list_items" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("cost_price_list_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "cost_price_lists_read" ON "cost_price_lists" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("cost_price_lists"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "cost_price_lists_insert" ON "cost_price_lists" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("cost_price_lists"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "cost_price_lists"."imported_by" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "products_read" ON "products" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("products"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "products_insert" ON "products" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("products"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "products_update" ON "products" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("products"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')) WITH CHECK ("products"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "products_delete" ON "products" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("products"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));
--> statement-breakpoint
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.cost_price_lists FORCE ROW LEVEL SECURITY;
ALTER TABLE public.cost_price_list_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.products, public.cost_price_lists, public.cost_price_list_items FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.products, public.cost_price_lists, public.cost_price_list_items TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
GRANT INSERT (id, name, sku, brand, category, subcategory, description, icon, show_sku_on_proposal) ON public.products TO crm_app;
GRANT UPDATE (name, sku, brand, category, subcategory, description, icon, show_sku_on_proposal, updated_at) ON public.products TO crm_app;
GRANT DELETE ON public.products TO crm_app;
GRANT INSERT, UPDATE, DELETE ON public.products TO crm_ops;
--> statement-breakpoint
-- Session defaults supply tenant and actor. History has no UPDATE, DELETE or TRUNCATE grant.
GRANT INSERT (id, content_hash, name, manufacturer, file_name, currency, total_products, created_products) ON public.cost_price_lists TO crm_app;
GRANT INSERT (batch_id, product_id, line_no, sku, name, category, amount, disposition) ON public.cost_price_list_items TO crm_app;
GRANT INSERT ON public.cost_price_lists, public.cost_price_list_items TO crm_ops;
--> statement-breakpoint
CREATE TRIGGER products_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
CREATE TRIGGER cost_price_lists_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.cost_price_lists
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
CREATE TRIGGER cost_price_list_items_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.cost_price_list_items
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
