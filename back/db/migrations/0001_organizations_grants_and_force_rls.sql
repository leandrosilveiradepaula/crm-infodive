-- Força RLS em public.organizations e concede privilégios mínimos por papel (AD-4, AD-5, AD-9).
ALTER TABLE "public"."organizations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "public"."organizations" FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."organizations" TO "crm_app";
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."organizations" TO "crm_ops";
--> statement-breakpoint
GRANT SELECT ON TABLE "public"."organizations" TO "crm_backup";
