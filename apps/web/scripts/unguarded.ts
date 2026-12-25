/** Every table with agency data must hide other agencies, and the app may never delete from it. Lists the ones that fail. */
export const UNGUARDED_TABLES = `
  select c.relname as name
  from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'agency_id' and not a.attisdropped
  where c.relkind in ('r', 'p', 'v', 'm') and c.relnamespace = 'public'::regnamespace and (
    not c.relrowsecurity
    or has_table_privilege('checkout_app', c.oid, 'delete, truncate')
    or exists (
      select 1 from pg_policy p
      where p.polrelid = c.oid and p.polpermissive
        and coalesce(pg_get_expr(p.polqual, p.polrelid), '') !~ '^\\(agency_id = \\(NULLIF\\(current_setting\\(''app.agency_id'''
    )
  )
  order by 1`;
