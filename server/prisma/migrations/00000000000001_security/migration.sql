-- Row level security, check constraints and guard rails that Prisma cannot express.
-- RLS is not FORCEd: the owner role runs migrations, the API connects as a separate
-- non-owner role and is refused at startup if it could bypass these policies.

CREATE FUNCTION app_current_school() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.school_id', true), '')::uuid $$;

ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON schools
  USING (id = app_current_school()) WITH CHECK (id = app_current_school());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['roles','role_permissions','users','user_roles','sessions',
                           'refresh_tokens','password_tokens','audit_logs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school())', t);
  END LOOP;
END $$;

-- Sign in needs the school id before a tenant context exists. This returns only id and status.
CREATE FUNCTION app_find_school_by_code(p_code text)
  RETURNS TABLE (id uuid, status school_status)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT s.id, s.status FROM schools s WHERE s.code = p_code $$;
REVOKE ALL ON FUNCTION app_find_school_by_code(text) FROM PUBLIC;

ALTER TABLE schools ADD CONSTRAINT schools_code_format CHECK (code ~ '^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$');
ALTER TABLE users ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));
ALTER TABLE users ADD CONSTRAINT users_active_has_password CHECK (status <> 'ACTIVE' OR password_hash IS NOT NULL);
ALTER TABLE users ADD CONSTRAINT users_failed_count_positive CHECK (failed_login_count >= 0);

-- Admin permissions are implicit. Admin-only permissions can never be granted to a role row.
CREATE FUNCTION app_reject_admin_only_grant() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM permissions p WHERE p.id = NEW.permission_id AND p.admin_only) THEN
    RAISE EXCEPTION 'admin only permission cannot be granted to a role';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER role_permissions_no_admin_only
  BEFORE INSERT OR UPDATE ON role_permissions
  FOR EACH ROW EXECUTE FUNCTION app_reject_admin_only_grant();
