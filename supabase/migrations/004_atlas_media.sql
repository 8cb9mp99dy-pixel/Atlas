-- Atlas 1.5: a private Storage bucket for journal videos. Nobody reaches it directly (no
-- policies for anon or authenticated): the Edge Function atlas-media hands out signed links,
-- only under the folder named after the board's sha256. 50 MB a video, videos only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('atlas-media', 'atlas-media', false, 52428800, array['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
