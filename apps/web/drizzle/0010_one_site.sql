DROP INDEX "address_blocks_address";--> statement-breakpoint
DROP INDEX "shops_active_address";--> statement-breakpoint
CREATE INDEX "address_blocks_address" ON "address_blocks" USING btree ("agency_id",split_part("base_url", '://', 2)) WHERE "address_blocks"."lifted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "shops_active_address" ON "shops" USING btree ("agency_id",split_part("base_url", '://', 2)) WHERE "shops"."archived_at" is null;