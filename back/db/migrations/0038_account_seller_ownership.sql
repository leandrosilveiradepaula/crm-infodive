ALTER TABLE "accounts" ADD COLUMN "responsible_seller_id" uuid;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_responsible_seller_id_profiles_id_fk" FOREIGN KEY ("responsible_seller_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_org_seller_idx" ON "accounts" USING btree ("organization_id","responsible_seller_id");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_client_seller_check" CHECK ("accounts"."responsible_seller_id" IS NULL OR "accounts"."relationship_type" = 'Cliente');--> statement-breakpoint
ALTER POLICY "account_branches_commercial_insert" ON "account_branches" TO crm_app WITH CHECK ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM public.accounts AS parent
                    WHERE parent.id = "account_branches"."account_id"
                      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_branches"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
));--> statement-breakpoint
ALTER POLICY "account_branches_actor_update" ON "account_branches" TO crm_app USING ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_branches"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
) OR EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('operacoes')
))) WITH CHECK ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM public.accounts AS parent
                    WHERE parent.id = "account_branches"."account_id"
                      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND (EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_branches"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
) OR EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('operacoes')
)));--> statement-breakpoint
ALTER POLICY "account_branches_commercial_delete" ON "account_branches" TO crm_app USING ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_branches"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
));--> statement-breakpoint
ALTER POLICY "account_documents_commercial_insert" ON "account_documents" TO crm_app WITH CHECK ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND "account_documents"."uploaded_by" = NULLIF(current_setting('app.user_id', true), '')::uuid
                AND "account_documents"."deleted_at" IS NULL
                AND "account_documents"."deleted_by" IS NULL
                AND EXISTS (
                    SELECT 1 FROM public.accounts AS parent
                    WHERE parent.id = "account_documents"."account_id"
                      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND EXISTS (
                    SELECT 1 FROM public.stored_files AS sf
                    WHERE sf.id = "account_documents"."stored_file_id"
                      AND sf.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND sf.entity_type = 'account' AND sf.entity_id = "account_documents"."account_id"
                      AND sf.status = 'active'
                )
                AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_documents"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
));--> statement-breakpoint
ALTER POLICY "account_documents_admin_update" ON "account_documents" TO crm_app USING ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_documents"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
)) WITH CHECK ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("account_documents"."deleted_by" IS NULL OR "account_documents"."deleted_by" = NULLIF(current_setting('app.user_id', true), '')::uuid)
                AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "account_documents"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
));--> statement-breakpoint
ALTER POLICY "accounts_commercial_insert" ON "accounts" TO crm_app WITH CHECK ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (
                (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) AND "accounts"."responsible_seller_id" IS NULL) OR
                (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND "accounts"."responsible_seller_id" IS NOT DISTINCT FROM
                    CASE WHEN "accounts"."relationship_type" = 'Cliente' THEN NULLIF(current_setting('app.user_id', true), '')::uuid END)
            ));--> statement-breakpoint
ALTER POLICY "accounts_actor_update" ON "accounts" TO crm_app USING ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND ((EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND "accounts"."responsible_seller_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) OR EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('operacoes')
))) WITH CHECK ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('operacoes')
) OR EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
)));--> statement-breakpoint
ALTER POLICY "contacts_commercial_insert" ON "contacts" TO crm_app WITH CHECK ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "contacts"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
));--> statement-breakpoint
ALTER POLICY "contacts_commercial_update" ON "contacts" TO crm_app USING ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "contacts"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
)) WITH CHECK ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "contacts"."account_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
));--> statement-breakpoint
ALTER POLICY "deals_role_read" ON "deals" TO crm_app USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) OR (pg_trigger_depth() > 0 AND "deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
        AND "deals"."account_id" = NULLIF(current_setting('app.account_transfer_id', true), '')::uuid
        AND "deals"."owner_id" = NULLIF(current_setting('app.account_transfer_seller', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."stage" IN ('qualification','proposal','negotiation')) OR ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'operacoes') AND "deals"."stage" = 'won'));--> statement-breakpoint
ALTER POLICY "deals_commercial_update" ON "deals" TO crm_app USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))) WITH CHECK (("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) OR (pg_trigger_depth() > 0 AND "deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
        AND "deals"."account_id" = NULLIF(current_setting('app.account_transfer_id', true), '')::uuid
        AND "deals"."owner_id" = NULLIF(current_setting('app.account_transfer_seller', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."stage" IN ('qualification','proposal','negotiation'))) AND EXISTS (SELECT 1 FROM public.profiles owner WHERE owner.id = "deals"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)
        AND ("deals"."account_id" IS NULL OR EXISTS (SELECT 1 FROM public.accounts account WHERE account.id = "deals"."account_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)) AND ("deals"."stage" <> 'won' OR num_nonnulls("deals"."closing_evidence_file_id", "deals"."closing_evidence_proposal_id") = 1));--> statement-breakpoint
ALTER POLICY "stored_files_actor_insert" ON "stored_files" TO crm_app WITH CHECK ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("stored_files"."entity_type" <> 'account' OR EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "stored_files"."entity_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
))
                AND "stored_files"."uploaded_by" = NULLIF(current_setting('app.user_id', true), '')::uuid
                AND "stored_files"."status" = 'pending'
                AND "stored_files"."deleted_at" IS NULL
                AND "stored_files"."deleted_by" IS NULL
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                ));--> statement-breakpoint
ALTER POLICY "stored_files_actor_update" ON "stored_files" TO crm_app USING ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("stored_files"."entity_type" <> 'account' OR EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "stored_files"."entity_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
))
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                )) WITH CHECK ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("stored_files"."entity_type" <> 'account' OR EXISTS (
    SELECT 1 FROM public.accounts parent WHERE parent.id = "stored_files"."entity_id"
      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('vendedor')
) AND parent.responsible_seller_id = NULLIF(current_setting('app.user_id', true), '')::uuid))
))
                AND ("stored_files"."deleted_by" IS NULL OR "stored_files"."deleted_by" = NULLIF(current_setting('app.user_id', true), '')::uuid)
                AND ("stored_files"."status" <> 'deleted' OR "stored_files"."entity_type" = 'account' OR EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active' AND actor.role = 'admin'
                ))
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                ));

--> statement-breakpoint
GRANT UPDATE (responsible_seller_id) ON public.accounts TO crm_app;
--> statement-breakpoint
CREATE FUNCTION public.assign_account_seller_on_create() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF current_user = 'crm_app' AND NEW.relationship_type = 'Cliente'
        AND NEW.responsible_seller_id IS NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(
            'account-seller:' || NEW.organization_id::text || ':' || current_setting('app.user_id'), 0
        ));
        SELECT actor.id INTO NEW.responsible_seller_id
        FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND actor.organization_id = NEW.organization_id
          AND actor.role = 'vendedor' AND actor.status = 'active';
    END IF;
    RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.assign_account_seller_on_create() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER accounts_initial_seller BEFORE INSERT ON public.accounts
    FOR EACH ROW EXECUTE FUNCTION public.assign_account_seller_on_create();
--> statement-breakpoint
CREATE FUNCTION public.transfer_account_seller() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor_id uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
    actor_role text;
    moved integer := 0;
BEGIN
    IF current_user <> 'crm_app' OR NEW.responsible_seller_id IS NOT DISTINCT FROM OLD.responsible_seller_id THEN
        RETURN NEW;
    END IF;

    SELECT role INTO actor_role FROM public.profiles
    WHERE id = actor_id AND organization_id = OLD.organization_id AND status = 'active';
    IF actor_role IS DISTINCT FROM 'admin'
        AND NOT (actor_role IS NOT DISTINCT FROM 'vendedor' AND OLD.responsible_seller_id IS NOT DISTINCT FROM actor_id) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'CRM_FORBIDDEN';
    END IF;
    -- A profile cannot be archived or change role while becoming responsible.
    PERFORM pg_advisory_xact_lock(hashtextextended(
        'account-seller:' || OLD.organization_id::text || ':' || NEW.responsible_seller_id::text, 0
    ));
    IF NEW.relationship_type <> 'Cliente' OR NOT EXISTS (
        SELECT 1 FROM public.profiles seller WHERE seller.id = NEW.responsible_seller_id
          AND seller.organization_id = OLD.organization_id AND seller.role = 'vendedor' AND seller.status = 'active'
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'CRM_VALIDATION';
    END IF;

    IF OLD.responsible_seller_id IS NOT NULL THEN
        PERFORM set_config('app.account_transfer_id', OLD.id::text, true);
        PERFORM set_config('app.account_transfer_seller', NEW.responsible_seller_id::text, true);
        UPDATE public.deals
        SET owner_id = NEW.responsible_seller_id, revision = revision + 1, updated_at = now()
        WHERE organization_id = OLD.organization_id AND account_id = OLD.id
          AND owner_id = OLD.responsible_seller_id AND stage IN ('qualification', 'proposal', 'negotiation');
        GET DIAGNOSTICS moved = ROW_COUNT;
        PERFORM set_config('app.account_transfer_id', '', true);
        PERFORM set_config('app.account_transfer_seller', '', true);
    END IF;

    NEW.revision := OLD.revision + 1;
    NEW.updated_at := now();
    INSERT INTO public.audit_events (action, entity, entity_id, "before", "after")
    VALUES ('account.seller_transferred', 'accounts', OLD.id,
        jsonb_build_object('responsible_seller_id', OLD.responsible_seller_id),
        jsonb_build_object('responsible_seller_id', NEW.responsible_seller_id, 'open_opportunities_transferred', moved));

    RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.transfer_account_seller() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER accounts_transfer_seller BEFORE UPDATE OF responsible_seller_id ON public.accounts
    FOR EACH ROW EXECUTE FUNCTION public.transfer_account_seller();
