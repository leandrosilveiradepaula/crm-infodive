ALTER TABLE "deals" ADD COLUMN "is_new_client" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE POLICY "commission_rules_calculation_read" ON "commission_rules" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("commission_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
            AND (EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'operacoes') OR ("commission_rules"."seller_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor'))));
--> statement-breakpoint
GRANT INSERT (is_new_client), UPDATE (is_new_client) ON TABLE public.deals TO crm_app;
