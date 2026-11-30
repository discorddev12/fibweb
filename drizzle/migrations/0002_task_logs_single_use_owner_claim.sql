CREATE TABLE public.task_log_owner_claims (token text PRIMARY KEY, expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'));
GRANT ALL ON public.task_log_owner_claims TO service_role;
ALTER TABLE public.task_log_owner_claims ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.task_log_profile_signup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE handle text; owner_account boolean := false;
BEGIN
 handle := lower(trim(NEW.raw_user_meta_data->>'username'));
 IF handle IS NULL OR handle !~ '^[a-z0-9][a-z0-9._-]{2,31}$' THEN RAISE EXCEPTION 'A valid username is required.'; END IF;
 IF handle = 'exorcist.aaron' THEN
  DELETE FROM public.task_log_owner_claims WHERE token = NEW.raw_user_meta_data->>'_owner_claim' AND expires_at > now() RETURNING true INTO owner_account;
  IF NOT COALESCE(owner_account,false) THEN RAISE EXCEPTION 'This username is reserved.'; END IF;
 END IF;
 INSERT INTO public.profiles (id,username,status) VALUES (NEW.id,handle,CASE WHEN owner_account THEN 'approved' ELSE 'pending' END);
 INSERT INTO public.user_roles (user_id,role) VALUES (NEW.id,CASE WHEN owner_account THEN 'admin'::public.app_role ELSE 'user'::public.app_role END);
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.task_log_profile_signup() FROM PUBLIC, anon, authenticated;