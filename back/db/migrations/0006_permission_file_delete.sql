ALTER POLICY "stored_files_actor_update" ON "stored_files" TO crm_app USING ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                )) WITH CHECK ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("stored_files"."deleted_by" IS NULL OR "stored_files"."deleted_by" = NULLIF(current_setting('app.user_id', true), '')::uuid)
                AND ("stored_files"."status" <> 'deleted' OR EXISTS (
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