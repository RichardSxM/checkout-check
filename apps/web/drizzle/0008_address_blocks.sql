CREATE TABLE "address_blocks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"base_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lifted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "address_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "permissions_address";--> statement-breakpoint
ALTER TABLE "address_blocks" ADD CONSTRAINT "address_blocks_agency_id_shop_id_shops_agency_id_id_fk" FOREIGN KEY ("agency_id","shop_id") REFERENCES "public"."shops"("agency_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "address_blocks_one_active" ON "address_blocks" USING btree ("shop_id","base_url") WHERE "address_blocks"."lifted_at" is null;--> statement-breakpoint
CREATE INDEX "address_blocks_address" ON "address_blocks" USING btree ("agency_id","base_url") WHERE "address_blocks"."lifted_at" is null;--> statement-breakpoint
CREATE POLICY "address_blocks_own_agency" ON "address_blocks" AS PERMISSIVE FOR ALL TO "checkout_app" USING ("address_blocks"."agency_id" = nullif(current_setting('app.agency_id', true), '')::uuid);