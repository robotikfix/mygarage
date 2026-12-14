-- MyGarage v4.1 — scheduled jobs (run ONCE in the MyGarage project's SQL editor AFTER deploying the edge functions).
-- Replace <PROJECT_REF> and <CRON_SECRET> first. Needs the pg_cron and pg_net extensions (Database → Extensions).
-- Not part of install.sql because it contains your project address and secret.
create extension if not exists pg_cron; create extension if not exists pg_net;
select cron.schedule('mg-wa-send', '* * * * *', $$ select net.http_post('https://<PROJECT_REF>.supabase.co/functions/v1/wa-send', '{}'::jsonb, headers => '{"x-cron-secret":"<CRON_SECRET>","Content-Type":"application/json"}'::jsonb) $$);
-- 06:00 UTC = 07:00 Lagos
select cron.schedule('mg-expiry-reminders', '0 6 * * *', $$ select net.http_post('https://<PROJECT_REF>.supabase.co/functions/v1/notify-cron', '{}'::jsonb, headers => '{"x-cron-secret":"<CRON_SECRET>","Content-Type":"application/json"}'::jsonb) $$);
select cron.schedule('mg-reconcile', '17 * * * *', $$ select net.http_post('https://<PROJECT_REF>.supabase.co/functions/v1/reconcile', '{}'::jsonb, headers => '{"x-cron-secret":"<CRON_SECRET>","Content-Type":"application/json"}'::jsonb) $$);
select cron.schedule('mg-privacy-worker', '*/10 * * * *', $$ select net.http_post('https://<PROJECT_REF>.supabase.co/functions/v1/privacy-worker', '{}'::jsonb, headers => '{"x-cron-secret":"<CRON_SECRET>","Content-Type":"application/json"}'::jsonb) $$);
