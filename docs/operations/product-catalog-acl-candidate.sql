-- Review-only candidate; generate the version with the Supabase CLI in isolated QA.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.products FROM PUBLIC, anon, authenticated;
DO $catalog_acl$
DECLARE r text; p text; col record;
BEGIN
 IF current_setting('server_version_num')::integer >= 170000 THEN
   EXECUTE 'REVOKE MAINTAIN ON public.products FROM PUBLIC, anon, authenticated';
 END IF;
 FOR col IN SELECT attname FROM pg_attribute WHERE attrelid='public.products'::regclass AND attnum>0 AND NOT attisdropped LOOP
   EXECUTE format('REVOKE INSERT (%1$I), UPDATE (%1$I), REFERENCES (%1$I) ON public.products FROM PUBLIC, anon, authenticated',col.attname);
 END LOOP;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   FOREACH p IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
     IF has_table_privilege(r,'public.products',p) THEN RAISE EXCEPTION 'CRM_CATALOG_DIRECT_WRITE_REMAINS'; END IF;
   END LOOP;
   IF current_setting('server_version_num')::integer >= 170000 THEN
     IF has_table_privilege(r,'public.products','MAINTAIN') THEN RAISE EXCEPTION 'CRM_CATALOG_MAINTAIN_REMAINS'; END IF;
   END IF;
   FOREACH p IN ARRAY ARRAY['INSERT','UPDATE','REFERENCES'] LOOP
     IF has_any_column_privilege(r,'public.products',p) THEN RAISE EXCEPTION 'CRM_CATALOG_COLUMN_WRITE_REMAINS'; END IF;
   END LOOP;
 END LOOP;
 FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
   IF NOT has_table_privilege('service_role','public.products',p) THEN RAISE EXCEPTION 'CRM_CATALOG_SERVER_GRANT_MISSING'; END IF;
 END LOOP;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.products'::regclass) THEN RAISE EXCEPTION 'CRM_CATALOG_RLS_MISSING'; END IF;
END $catalog_acl$;
COMMIT;
