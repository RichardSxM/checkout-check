CREATE TABLE "checkpoints" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"scan_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"screenshot_key" text,
	"tab_stops" integer NOT NULL,
	"tab_limit_reached" boolean NOT NULL,
	CONSTRAINT "checkpoints_agency_scan_id" UNIQUE("agency_id","scan_id","id"),
	CONSTRAINT "checkpoints_position" UNIQUE("scan_id","position")
);
--> statement-breakpoint
ALTER TABLE "checkpoints" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "findings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"scan_id" uuid NOT NULL,
	"checkpoint_id" uuid,
	"position" integer NOT NULL,
	"location" text NOT NULL,
	"rule" text NOT NULL,
	"criteria" text[] NOT NULL,
	"title" text NOT NULL,
	"fix" text NOT NULL,
	"severity" text NOT NULL,
	"certainty" text NOT NULL,
	"wcag22_only" boolean NOT NULL,
	"help_url" text,
	"elements" jsonb NOT NULL,
	CONSTRAINT "findings_position" UNIQUE("scan_id","position"),
	CONSTRAINT "findings_severity" CHECK ("findings"."severity" in ('critical', 'serious', 'moderate', 'minor')),
	CONSTRAINT "findings_certainty" CHECK ("findings"."certainty" in ('detected', 'review'))
);
--> statement-breakpoint
ALTER TABLE "findings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "scans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"journey_id" uuid NOT NULL,
	"journey_version_id" uuid NOT NULL,
	"permission_id" uuid,
	"base_url" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"requested_by" uuid,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"stop_requested_at" timestamp with time zone,
	"stop_reason" text,
	"error" text,
	CONSTRAINT "scans_agency_id" UNIQUE("agency_id","id"),
	CONSTRAINT "scans_status" CHECK ("scans"."status" in ('queued', 'running', 'finished', 'partial', 'failed', 'cancelled')),
	CONSTRAINT "scans_stop_reason" CHECK ("scans"."stop_reason" in ('permission-withdrawn', 'address-changed', 'shop-archived', 'agency-closed', 'permission-expired')),
	CONSTRAINT "scans_ended" CHECK (("scans"."ended_at" is null) = ("scans"."status" in ('queued', 'running'))),
	CONSTRAINT "scans_finished" CHECK ("scans"."status" <> 'finished' or "scans"."stop_requested_at" is null)
);
--> statement-breakpoint
ALTER TABLE "scans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_agency_id_scan_id_scans_agency_id_id_fk" FOREIGN KEY ("agency_id","scan_id") REFERENCES "public"."scans"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_agency_id_scan_id_scans_agency_id_id_fk" FOREIGN KEY ("agency_id","scan_id") REFERENCES "public"."scans"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_checkpoint_fk" FOREIGN KEY ("agency_id","scan_id","checkpoint_id") REFERENCES "public"."checkpoints"("agency_id","scan_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_agency_id_shop_id_shops_agency_id_id_fk" FOREIGN KEY ("agency_id","shop_id") REFERENCES "public"."shops"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_journey_fk" FOREIGN KEY ("agency_id","shop_id","journey_id") REFERENCES "public"."journeys"("agency_id","shop_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_journey_version_fk" FOREIGN KEY ("agency_id","journey_id","journey_version_id") REFERENCES "public"."journey_versions"("agency_id","journey_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_permission_fk" FOREIGN KEY ("agency_id","shop_id","permission_id") REFERENCES "public"."permissions"("agency_id","shop_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scans_one_active" ON "scans" USING btree ("journey_id") WHERE "scans"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "scans_shop" ON "scans" USING btree ("shop_id","id");--> statement-breakpoint
CREATE POLICY "checkpoints_own_agency" ON "checkpoints" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("checkpoints"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "findings_own_agency" ON "findings" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("findings"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "scans_own_agency" ON "scans" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("scans"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);