CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 username text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.user_roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 role public.app_role NOT NULL,
 UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role); $$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY profiles_admin_update ON public.profiles FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY roles_read_own ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE FUNCTION public.task_log_profile_signup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE handle text; owner_account boolean;
BEGIN
 handle := lower(trim(NEW.raw_user_meta_data->>'username'));
 IF handle IS NULL OR handle !~ '^[a-z0-9][a-z0-9._-]{2,31}$' THEN RAISE EXCEPTION 'A valid username is required.'; END IF;
 owner_account := handle = 'exorcist.aaron' AND COALESCE(NEW.raw_app_meta_data->>'task_log_owner', '') = 'true';
 IF handle = 'exorcist.aaron' AND NOT owner_account THEN RAISE EXCEPTION 'This username is reserved.'; END IF;
 INSERT INTO public.profiles (id,username,status) VALUES (NEW.id,handle,CASE WHEN owner_account THEN 'approved' ELSE 'pending' END);
 INSERT INTO public.user_roles (user_id,role) VALUES (NEW.id,CASE WHEN owner_account THEN 'admin'::public.app_role ELSE 'user'::public.app_role END);
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.task_log_profile_signup() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER task_log_signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.task_log_profile_signup();
CREATE FUNCTION public.task_log_week() RETURNS date LANGUAGE sql STABLE SET search_path = public AS $$ SELECT ((now() AT TIME ZONE 'Europe/Berlin')::date - ((extract(dow FROM now() AT TIME ZONE 'Europe/Berlin')::integer + 2) % 7)); $$;
REVOKE ALL ON FUNCTION public.task_log_week() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.task_log_week() TO authenticated, service_role;
CREATE FUNCTION public.task_log_approved(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND status = 'approved'); $$;
REVOKE ALL ON FUNCTION public.task_log_approved(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.task_log_approved(uuid) TO authenticated, service_role;
CREATE TABLE public.task_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 week_start date NOT NULL DEFAULT public.task_log_week(),
 events integer NOT NULL DEFAULT 0 CHECK (events >= 0),
 hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (hours >= 0),
 trainings integer NOT NULL DEFAULT 0 CHECK (trainings >= 0),
 officer_reports integer NOT NULL DEFAULT 0 CHECK (officer_reports >= 0),
 mass_patrols integer NOT NULL DEFAULT 0 CHECK (mass_patrols >= 0),
 promotions boolean NOT NULL DEFAULT false,
 other_duties text NOT NULL DEFAULT '' CHECK (length(other_duties) <= 10000),
 admin_notes text NOT NULL DEFAULT '' CHECK (length(admin_notes) <= 10000),
 reviewed boolean NOT NULL DEFAULT false,
 removed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id,week_start)
);
GRANT SELECT, INSERT, UPDATE ON public.task_logs TO authenticated;
GRANT ALL ON public.task_logs TO service_role;
ALTER TABLE public.task_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY task_logs_read ON public.task_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin') OR (user_id = auth.uid() AND public.task_log_approved(auth.uid())));
CREATE POLICY task_logs_create ON public.task_logs FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin') OR (user_id = auth.uid() AND public.task_log_approved(auth.uid()) AND week_start = public.task_log_week() AND admin_notes = '' AND reviewed = false AND removed_at IS NULL));
CREATE POLICY task_logs_update ON public.task_logs FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin') OR (user_id = auth.uid() AND public.task_log_approved(auth.uid()) AND week_start = public.task_log_week() AND removed_at IS NULL)) WITH CHECK (public.has_role(auth.uid(), 'admin') OR (user_id = auth.uid() AND public.task_log_approved(auth.uid()) AND week_start = public.task_log_week() AND removed_at IS NULL));
CREATE FUNCTION public.validate_task_log_write() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF extract(dow FROM NEW.week_start) <> 5 THEN RAISE EXCEPTION 'Weekly logs must begin on Friday.'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.user_id) THEN RAISE EXCEPTION 'Unknown member.'; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF NEW.user_id <> OLD.user_id OR NEW.week_start <> OLD.week_start THEN RAISE EXCEPTION 'Log ownership and weekly period cannot change.'; END IF;
  IF NOT public.has_role(auth.uid(), 'admin') AND (NEW.admin_notes IS DISTINCT FROM OLD.admin_notes OR NEW.reviewed IS DISTINCT FROM OLD.reviewed OR NEW.removed_at IS DISTINCT FROM OLD.removed_at) THEN RAISE EXCEPTION 'Only the administrator can change review fields.'; END IF;
 END IF;
 NEW.updated_at := now();
 RETURN NEW;
END; $$;
CREATE TRIGGER task_logs_validate BEFORE INSERT OR UPDATE ON public.task_logs FOR EACH ROW EXECUTE FUNCTION public.validate_task_log_write();
CREATE INDEX task_logs_period_idx ON public.task_logs (week_start DESC);
COMMENT ON TABLE public.task_logs IS 'Permanent weekly history. Application removal uses removed_at; no authenticated DELETE permission.';