create table if not exists public.vault_sync_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null,
  ciphertext text not null,
  updated_at timestamptz not null default now(),
  constraint vault_sync_state_user_device primary key (user_id, device_id),
  constraint vault_sync_state_ciphertext_size check (octet_length(ciphertext) <= 1048576)
);

alter table public.vault_sync_state enable row level security;

revoke all on public.vault_sync_state from anon, authenticated;
grant select, insert, update, delete on public.vault_sync_state to authenticated;

create policy "Vault devices can read their encrypted state"
  on public.vault_sync_state
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Vault devices can create their encrypted state"
  on public.vault_sync_state
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Vault devices can update their encrypted state"
  on public.vault_sync_state
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Vault devices can delete their encrypted state"
  on public.vault_sync_state
  for delete
  to authenticated
  using (auth.uid() = user_id);
