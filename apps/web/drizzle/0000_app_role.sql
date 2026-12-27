-- The app signs in as this role. It owns nothing, and it cannot sign in until `pnpm db:setup` gives it a password.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkout_app') THEN
    CREATE ROLE checkout_app NOLOGIN;
  END IF;
END $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO checkout_app;--> statement-breakpoint
-- Postgres lets everyone call a new function. Here each one must be allowed by name.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
