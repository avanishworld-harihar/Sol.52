-- The legacy users_admin_all policy queried public.users from a policy on
-- public.users. That recursive lookup raises SQLSTATE 42P17 for anon and
-- authenticated reads, including unrelated policies that check admin status.
-- Keep the existing admin access rule while evaluating it as the function
-- owner, which can bypass RLS on public.users.

CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.sol52_is_legacy_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users AS u
    WHERE u.id = (SELECT auth.uid())
      AND u.role::text = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION private.sol52_is_legacy_admin() FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.sol52_is_legacy_admin() TO authenticated;

DROP POLICY IF EXISTS users_admin_all ON public.users;
CREATE POLICY users_admin_all
  ON public.users
  FOR ALL
  TO authenticated
  USING (private.sol52_is_legacy_admin())
  WITH CHECK (private.sol52_is_legacy_admin());
