-- File uploads for the Documents page.
--
-- Files are stored in Cloudflare R2. The `files` function (supabase/functions/files) checks who is
-- asking, then hands the browser a short-lived link to upload or open one file. The database row
-- says where each file lives, so files can later move to each hub's own Google Drive.

alter table public.files
  -- False until the upload has finished; unfinished uploads aren't shown and are cleared up
  add column uploaded boolean not null default false,
  add column content_type text not null default '' check (length(content_type) <= 200),
  add column storage text not null default 'r2' check (storage in ('r2', 'drive'));

-- Only the function creates, finishes and deletes file rows, so a hub can never point a row at
-- another hub's stored file. Hubs can still rename files and move them between their own folders.
revoke insert, update, delete on public.files from authenticated;
grant update (name, folder_id) on public.files to authenticated;

-- Deleting a folder would leave its files behind in storage, and the app doesn't offer it yet
revoke delete on public.folders from authenticated;
