CREATE TABLE public.task_log_setup_limits (key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 0, window_start timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.task_log_setup_limits TO service_role;
ALTER TABLE public.task_log_setup_limits ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.task_log_setup_attempt(_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
 INSERT INTO public.task_log_setup_limits(key,attempts,window_start) VALUES (_key,1,now())
 ON CONFLICT (key) DO UPDATE SET attempts = CASE WHEN task_log_setup_limits.window_start < now() - interval '10 minutes' THEN 1 ELSE task_log_setup_limits.attempts + 1 END,
 window_start = CASE WHEN task_log_setup_limits.window_start < now() - interval '10 minutes' THEN now() ELSE task_log_setup_limits.window_start END
 RETURNING attempts INTO n;
 RETURN n <= 10;
END; $$;
REVOKE ALL ON FUNCTION public.task_log_setup_attempt(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.task_log_setup_attempt(text) TO service_role;