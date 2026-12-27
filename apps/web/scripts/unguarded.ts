/** How Postgres writes our own rule down. Exact, so a rule with "or true" behind it does not pass. */
const OWN_AGENCY = `'(agency_id = (NULLIF(current_setting(''app.agency_id''::text, true), ''''::text))::uuid)'`;

/**
 * Every table with agency data must hide other agencies, and the app may never delete from it. Lists the ones that fail.
 * A rule has a side for reading ("using") and one for writing ("with check"). Each side that is set must be our own rule.
 */
export const UNGUARDED_TABLES = `
  select c.relname as name
  from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'agency_id' and not a.attisdropped
  where c.relkind in ('r', 'p', 'v', 'm') and c.relnamespace = 'public'::regnamespace and (
    not c.relrowsecurity
    or has_table_privilege('checkout_app', c.oid, 'delete, truncate')
    or exists (
      select 1 from pg_policy p, lateral (
        select pg_get_expr(p.polqual, p.polrelid) as reading, pg_get_expr(p.polwithcheck, p.polrelid) as writing
      ) side
      where p.polrelid = c.oid and p.polpermissive and (
        coalesce(reading, writing) is null or reading <> ${OWN_AGENCY} or writing <> ${OWN_AGENCY}
      )
    )
  )
  order by 1`;
