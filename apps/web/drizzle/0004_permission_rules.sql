GRANT SELECT, INSERT ON "permissions", "journeys", "journey_versions" TO checkout_app;--> statement-breakpoint
GRANT UPDATE ("ended_at", "ended_by", "end_reason") ON "permissions" TO checkout_app;--> statement-breakpoint
GRANT UPDATE ("name", "archived_at") ON "journeys" TO checkout_app;--> statement-breakpoint
-- The row is final from now on. Only the named person columns may still become empty, when that person is deleted.
CREATE FUNCTION refuse_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  person text;
BEGIN
  IF to_jsonb(NEW) - TG_ARGV IS DISTINCT FROM to_jsonb(OLD) - TG_ARGV THEN
    RAISE EXCEPTION 'this row of % is final', TG_TABLE_NAME;
  END IF;
  FOREACH person IN ARRAY TG_ARGV LOOP
    IF to_jsonb(NEW) ->> person IS DISTINCT FROM to_jsonb(OLD) ->> person AND to_jsonb(NEW) ->> person IS NOT NULL THEN
      RAISE EXCEPTION 'this row of % is final', TG_TABLE_NAME;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER permissions_final BEFORE UPDATE ON "permissions" FOR EACH ROW WHEN (OLD.ended_at IS NOT NULL)
  EXECUTE FUNCTION refuse_change('recorded_by', 'ended_by');--> statement-breakpoint
CREATE TRIGGER journey_versions_final BEFORE UPDATE ON "journey_versions" FOR EACH ROW
  EXECUTE FUNCTION refuse_change('created_by');
