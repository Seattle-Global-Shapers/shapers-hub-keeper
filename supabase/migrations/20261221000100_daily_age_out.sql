-- Every day, move members who have turned 30 to Alumni, for every hub.
-- (The app also runs this for its own hub at sign-in, so the change shows straight away.)
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('hubkeeper-age-out', '15 3 * * *', $$select count(*) from public.age_out(null)$$);
