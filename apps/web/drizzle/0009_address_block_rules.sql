GRANT SELECT, INSERT ON "address_blocks" TO checkout_app;--> statement-breakpoint
GRANT UPDATE ("lifted_at") ON "address_blocks" TO checkout_app;--> statement-breakpoint
-- Which addresses were blocked, and until when, is part of the proof. So a lifted block never changes again.
CREATE FUNCTION keep_lifted() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'this row of % is final', TG_TABLE_NAME;
END $$;--> statement-breakpoint
CREATE TRIGGER address_blocks_final BEFORE UPDATE ON "address_blocks" FOR EACH ROW WHEN (OLD.lifted_at IS NOT NULL)
  EXECUTE FUNCTION keep_lifted();
