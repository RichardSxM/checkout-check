GRANT SELECT, INSERT ON "scans", "checkpoints", "findings" TO checkout_app;--> statement-breakpoint
GRANT UPDATE ("status", "permission_id", "started_at", "ended_at", "stop_requested_at", "stop_reason", "error") ON "scans" TO checkout_app;--> statement-breakpoint
CREATE TRIGGER scans_final BEFORE UPDATE ON "scans" FOR EACH ROW WHEN (OLD.ended_at IS NOT NULL)
  EXECUTE FUNCTION refuse_change('requested_by');--> statement-breakpoint
CREATE FUNCTION check_scan_step() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status || ' ' || NEW.status NOT IN (
    'queued running', 'queued cancelled', 'queued failed', 'running finished', 'running partial', 'running failed'
  ) THEN
    RAISE EXCEPTION 'a scan cannot go from % to %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER scans_step BEFORE UPDATE ON "scans" FOR EACH ROW
  WHEN (OLD.ended_at IS NULL AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION check_scan_step();--> statement-breakpoint
-- For the scan job, which knows its scan but has no person. Also works for a closed agency,
-- so a scan that was still running can be saved and never keeps its journey occupied.
CREATE FUNCTION enter_scan(p_scan uuid) RETURNS TABLE (entered_agency uuid, closed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  SELECT s.agency_id INTO entered_agency FROM scans s WHERE s.id = p_scan;
  SELECT o.closed_at IS NOT NULL INTO closed FROM organization o WHERE o.id = entered_agency FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM set_config('app.agency_id', entered_agency::text, true), set_config('app.is_operator', 'false', true);
  RETURN NEXT;
END $$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION enter_scan(uuid) TO checkout_app;
