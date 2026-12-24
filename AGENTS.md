# Architecture
- Keep desktop Discord access separate from website authentication and verify Discord application identity in app-gate before service-role access; approved delegated head administrators may manage ordinary access records, while only the designated owner may delegate head access or change Task Logs administrator roles.
- Keep Task Logs identity in profiles and privileges in protected user_roles; enforce approval, ownership and archive write restrictions in database policies and triggers, because browser state is not authorization.
- Keep Task Logs period and duty helpers in a shared pure module; compute canonical periods in the database using the same timezone, because weekly rollover must work without a scheduled deletion job.
- Provision the reserved Task Logs owner through a server-validated private setup password and single-use service-only claims; never trust user-editable signup flags for privileges, because Auth may populate app metadata after signup triggers.
