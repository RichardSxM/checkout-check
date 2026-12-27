-- The one place that says how long something can be restored.
CREATE FUNCTION restore_until(p_since timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT p_since + interval '30 days'
$$;--> statement-breakpoint
-- Runs at the end of the transaction. The lock makes two owners who leave at the same moment wait for each other.
CREATE FUNCTION keep_an_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM organization o WHERE o.id = OLD.organization_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF; -- the whole agency is being deleted
  IF NOT EXISTS (SELECT 1 FROM member m WHERE m.organization_id = OLD.organization_id AND m.role = 'owner') THEN
    RAISE EXCEPTION 'an agency needs an owner' USING ERRCODE = 'check_violation', CONSTRAINT = 'agency_last_owner';
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER agency_last_owner AFTER UPDATE OR DELETE ON "member"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.role = 'owner') EXECUTE FUNCTION keep_an_owner();--> statement-breakpoint
-- Its own lock waits for all work in this agency, and new work waits for it. Gives false when this is not allowed.
CREATE FUNCTION close_agency(p_user uuid, p_agency uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM organization o WHERE o.id = p_agency AND o.closed_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM member m WHERE m.organization_id = p_agency AND m.user_id = p_user AND m.role = 'owner'
  ) THEN
    RETURN false;
  END IF;
  UPDATE organization SET closed_at = now(), closed_by = p_user WHERE id = p_agency;
  UPDATE scans SET status = 'cancelled', ended_at = now(), stop_reason = 'agency-closed'
    WHERE agency_id = p_agency AND status = 'queued';
  UPDATE scans SET stop_requested_at = now(), stop_reason = 'agency-closed'
    WHERE agency_id = p_agency AND status = 'running' AND stop_requested_at IS NULL;
  RETURN true;
END $$;--> statement-breakpoint
CREATE FUNCTION restore_agency(p_user uuid, p_agency uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  since timestamptz;
BEGIN
  SELECT o.closed_at INTO since FROM organization o WHERE o.id = p_agency FOR NO KEY UPDATE;
  IF since IS NULL OR NOT (is_operator(p_user) OR EXISTS (
    SELECT 1 FROM member m WHERE m.organization_id = p_agency AND m.user_id = p_user AND m.role = 'owner'
  )) THEN
    RETURN 'no-access';
  END IF;
  IF now() >= restore_until(since) THEN RETURN 'too-late'; END IF;
  UPDATE organization SET closed_at = NULL, closed_by = NULL WHERE id = p_agency;
  RETURN 'restored';
END $$;--> statement-breakpoint
CREATE FUNCTION list_closed_agencies(p_user uuid)
RETURNS TABLE (agency_id uuid, agency_name text, agency_closed_at timestamptz, days_left integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT o.id, o.name, o.closed_at, ceil(extract(epoch FROM restore_until(o.closed_at) - now()) / 86400)::integer
  FROM organization o
  WHERE now() < restore_until(o.closed_at) AND (is_operator(p_user) OR EXISTS (
    SELECT 1 FROM member m WHERE m.organization_id = o.id AND m.user_id = p_user AND m.role = 'owner'
  ))
  ORDER BY o.closed_at DESC
$$;--> statement-breakpoint
-- Deletes for good. Everything below an agency or shop goes with it. Only the owner of the database may call this.
CREATE FUNCTION purge_expired() RETURNS TABLE (agencies bigint, shops bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM organization o WHERE now() >= restore_until(o.closed_at);
  GET DIAGNOSTICS agencies = ROW_COUNT;
  DELETE FROM public.shops s WHERE now() >= restore_until(s.archived_at);
  GET DIAGNOSTICS shops = ROW_COUNT;
  RETURN NEXT;
END $$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION restore_until(timestamptz), close_agency(uuid, uuid), restore_agency(uuid, uuid),
  list_closed_agencies(uuid) TO checkout_app;
