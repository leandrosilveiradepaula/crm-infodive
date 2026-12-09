CREATE SCHEMA "auth";
--> statement-breakpoint
CREATE TABLE "auth"."account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth"."account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth"."session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "auth"."session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth"."user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "auth"."user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth"."verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth"."verification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth"."account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_account_user_id_idx" ON "auth"."account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_account_provider_account_unique" ON "auth"."account" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "auth_session_user_id_idx" ON "auth"."session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_session_expires_at_idx" ON "auth"."session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "auth_verification_identifier_idx" ON "auth"."verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "auth_verification_expires_at_idx" ON "auth"."verification" USING btree ("expires_at");--> statement-breakpoint
CREATE POLICY "auth_account_app_all" ON "auth"."account" AS PERMISSIVE FOR ALL TO "crm_app" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "auth_session_app_all" ON "auth"."session" AS PERMISSIVE FOR ALL TO "crm_app" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "auth_user_app_all" ON "auth"."user" AS PERMISSIVE FOR ALL TO "crm_app" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "auth_verification_app_all" ON "auth"."verification" AS PERMISSIVE FOR ALL TO "crm_app" USING (true) WITH CHECK (true);
--> statement-breakpoint
-- AD-9 / AD-16: auth.* tables hold pre-organization Better Auth state written
-- before an actor exists (no organization_id, no role/permission columns, and
-- no require_actor_context trigger). FORCE RLS + explicit grants restrict
-- runtime access exclusively to crm_app; crm_public and PUBLIC have zero access.
ALTER TABLE "auth"."user" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "auth"."session" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "auth"."account" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "auth"."verification" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON SCHEMA "auth" FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT USAGE ON SCHEMA "auth" TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
REVOKE ALL ON TABLE "auth"."user", "auth"."session", "auth"."account", "auth"."verification" FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "auth"."user", "auth"."session", "auth"."account", "auth"."verification" TO crm_app, crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE "auth"."user", "auth"."session", "auth"."account", "auth"."verification" TO crm_backup;
