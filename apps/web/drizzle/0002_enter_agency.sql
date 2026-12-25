-- What the app role may do. Everything that is not named here is refused.
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification", "member", "invitation" TO checkout_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "organization" TO checkout_app;--> statement-breakpoint
GRANT UPDATE ("name", "slug", "logo", "metadata") ON "organization" TO checkout_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "shops" TO checkout_app;--> statement-breakpoint
GRANT UPDATE ("name", "base_url", "platform", "archived_at", "archived_by") ON "shops" TO checkout_app;--> statement-breakpoint
CREATE FUNCTION is_operator(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM operators o WHERE o.user_id = p_user)
$$;--> statement-breakpoint
-- Chooses the agency for this transaction only. Gives no row when this person may not enter it.
-- The shared lock makes closing an agency wait for work in progress, and new work wait for the closing.
CREATE FUNCTION enter_agency(p_user uuid, p_agency uuid) RETURNS TABLE (member_role text, operator boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM organization o WHERE o.id = p_agency AND o.closed_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT m.role INTO member_role FROM member m WHERE m.organization_id = p_agency AND m.user_id = p_user;
  operator := is_operator(p_user);
  IF member_role IS NULL AND NOT operator THEN RETURN; END IF;
  PERFORM set_config('app.agency_id', p_agency::text, true), set_config('app.is_operator', operator::text, true);
  RETURN NEXT;
END $$;--> statement-breakpoint
-- Runs in its own transaction before the work, so the visit stays on record when the work fails.
CREATE FUNCTION log_operator_visit(p_user uuid, p_agency uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO operator_access_log (operator_id, agency_id)
  SELECT p_user, o.id FROM organization o WHERE o.id = p_agency AND o.closed_at IS NULL AND is_operator(p_user)
  ON CONFLICT DO NOTHING
$$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION is_operator(uuid), enter_agency(uuid, uuid), log_operator_visit(uuid, uuid) TO checkout_app;
