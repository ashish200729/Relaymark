CREATE TABLE "routes" (
	"source_id" uuid NOT NULL,
	"app_id" uuid NOT NULL,
	CONSTRAINT "routes_source_id_app_id_pk" PRIMARY KEY("source_id","app_id")
);
--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "is_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "retry_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "behaviour" text DEFAULT 'works' NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "last_test" jsonb;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "setup_finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "is_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routes_app_id_idx" ON "routes" USING btree ("app_id");--> statement-breakpoint
-- Until now every source of a project went to its one app.
INSERT INTO "routes" ("source_id", "app_id") SELECT "sources"."id", "apps"."id" FROM "sources" JOIN "apps" USING ("project_id");--> statement-breakpoint
UPDATE "projects" SET "setup_finished_at" = now() WHERE EXISTS (SELECT FROM "sources" WHERE "project_id" = "projects"."id") AND EXISTS (SELECT FROM "apps" WHERE "project_id" = "projects"."id");
