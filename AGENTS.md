# Architecture
- Keep promotion parsing and rank allocation in the shared pure module used by the page and Cloud function so previews and writes use the same rules.
- Validate High Command access server-side with short-lived signed sessions; keep the shared password and Google Sheets credentials out of browser code.
- Limit promotion writes to the configured FIB roster; re-read and validate a signed preview before one atomic Google Sheets batch update, preserving rank, callsign, duties, and formulas.
- Keep Task Logs identity in profiles and privileges in protected user_roles; enforce approval, ownership and archive write restrictions in database policies and triggers, because browser state is not authorization.
- Keep Task Logs period and duty helpers in a shared pure module; compute canonical periods in the database using the same timezone, because weekly rollover must work without a scheduled deletion job.
- Provision the reserved Task Logs owner through a server-validated private setup password and single-use service-only claims; never trust user-editable signup flags for privileges, because Auth may populate app metadata after signup triggers.
