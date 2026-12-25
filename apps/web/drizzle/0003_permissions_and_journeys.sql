CREATE TABLE "permissions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"number" bigint GENERATED ALWAYS AS IDENTITY (sequence name "permissions_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"base_url" text NOT NULL,
	"kind" text NOT NULL,
	"granted_by_name" text NOT NULL,
	"granted_on" date NOT NULL,
	"expires_on" date,
	"note" text,
	"recorded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" uuid,
	"end_reason" text,
	CONSTRAINT "permissions_agency_shop_id" UNIQUE("agency_id","shop_id","id"),
	CONSTRAINT "permissions_kind" CHECK ("permissions"."kind" in ('own-site', 'written-permission')),
	CONSTRAINT "permissions_end_reason" CHECK ("permissions"."end_reason" in ('withdrawn', 'replaced', 'address-changed')),
	CONSTRAINT "permissions_ended_together" CHECK (("permissions"."ended_at" is null) = ("permissions"."end_reason" is null)),
	CONSTRAINT "permissions_dates" CHECK ("permissions"."expires_on" >= "permissions"."granted_on")
);
--> statement-breakpoint
ALTER TABLE "permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "journey_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"journey_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"steps" jsonb NOT NULL,
	"fills_forms" boolean NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journey_versions_agency_journey_id" UNIQUE("agency_id","journey_id","id"),
	CONSTRAINT "journey_versions_number" UNIQUE("journey_id","number")
);
--> statement-breakpoint
ALTER TABLE "journey_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "journeys" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "journeys_agency_id" UNIQUE("agency_id","id"),
	CONSTRAINT "journeys_agency_shop_id" UNIQUE("agency_id","shop_id","id")
);
--> statement-breakpoint
ALTER TABLE "journeys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "permissions" ADD CONSTRAINT "permissions_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissions" ADD CONSTRAINT "permissions_ended_by_user_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissions" ADD CONSTRAINT "permissions_agency_id_shop_id_shops_agency_id_id_fk" FOREIGN KEY ("agency_id","shop_id") REFERENCES "public"."shops"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journey_versions" ADD CONSTRAINT "journey_versions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journey_versions" ADD CONSTRAINT "journey_versions_agency_id_journey_id_journeys_agency_id_id_fk" FOREIGN KEY ("agency_id","journey_id") REFERENCES "public"."journeys"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_agency_id_shop_id_shops_agency_id_id_fk" FOREIGN KEY ("agency_id","shop_id") REFERENCES "public"."shops"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "permissions_one_active" ON "permissions" USING btree ("shop_id") WHERE "permissions"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "permissions_shop" ON "permissions" USING btree ("shop_id","number");--> statement-breakpoint
CREATE INDEX "permissions_address" ON "permissions" USING btree ("agency_id","base_url","number");--> statement-breakpoint
CREATE UNIQUE INDEX "journeys_active_name" ON "journeys" USING btree ("shop_id","name") WHERE "journeys"."archived_at" is null;--> statement-breakpoint
CREATE POLICY "permissions_own_agency" ON "permissions" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("permissions"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "journey_versions_own_agency" ON "journey_versions" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("journey_versions"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "journey_versions_operator_insert" ON "journey_versions" AS RESTRICTIVE FOR INSERT TO "checkout_app" WITH CHECK (current_setting('app.is_operator', true) = 'true');--> statement-breakpoint
CREATE POLICY "journey_versions_operator_update" ON "journey_versions" AS RESTRICTIVE FOR UPDATE TO "checkout_app" USING (current_setting('app.is_operator', true) = 'true');--> statement-breakpoint
CREATE POLICY "journeys_own_agency" ON "journeys" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("journeys"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "journeys_operator_insert" ON "journeys" AS RESTRICTIVE FOR INSERT TO "checkout_app" WITH CHECK (current_setting('app.is_operator', true) = 'true');--> statement-breakpoint
CREATE POLICY "journeys_operator_update" ON "journeys" AS RESTRICTIVE FOR UPDATE TO "checkout_app" USING (current_setting('app.is_operator', true) = 'true');