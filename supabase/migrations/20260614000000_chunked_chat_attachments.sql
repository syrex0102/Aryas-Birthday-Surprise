-- Support chunked E2EE attachments up to 2 GB+: metadata columns for the
-- chunked layout and a relaxed size ceiling (bytes live in Storage, not the DB).

alter table public.private_chat_attachments
  add column if not exists chunked boolean not null default false,
  add column if not exists chunk_count integer,
  add column if not exists chunk_plain_bytes integer;

alter table public.private_chat_attachments
  drop constraint if exists private_chat_attachments_size_bytes_check;

alter table public.private_chat_attachments
  add constraint private_chat_attachments_size_bytes_check
  check (size_bytes > 0 and size_bytes <= 5368709120);
