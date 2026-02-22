-- Set project default timezone to Malawi (CAT, UTC+02:00)
-- This affects timezone-aware functions like now(), current_date, and date casts
-- for sessions using database defaults.

ALTER DATABASE postgres SET timezone TO 'Africa/Blantyre';

-- Ensure common Supabase roles also default to CAT in new sessions.
ALTER ROLE authenticator SET timezone TO 'Africa/Blantyre';
ALTER ROLE authenticated SET timezone TO 'Africa/Blantyre';
ALTER ROLE anon SET timezone TO 'Africa/Blantyre';
ALTER ROLE service_role SET timezone TO 'Africa/Blantyre';
ALTER ROLE postgres SET timezone TO 'Africa/Blantyre';
