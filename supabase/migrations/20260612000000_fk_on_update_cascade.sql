-- Allow primary-device re-provisioning (new device_id, same vault) to succeed.
-- register_primary_vault_device updates private_vault_devices.device_id; without
-- ON UPDATE CASCADE every referencing table violates its FK and registration
-- fails with 23503, leaving the device unauthorized for sync, messenger, and calls.

alter table public.private_call_sessions
  drop constraint private_call_sessions_vault_id_caller_device_id_fkey,
  add constraint private_call_sessions_vault_id_caller_device_id_fkey
    foreign key (vault_id, caller_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_call_signals
  drop constraint private_call_signals_vault_id_sender_device_id_fkey,
  add constraint private_call_signals_vault_id_sender_device_id_fkey
    foreign key (vault_id, sender_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_chat_attachments
  drop constraint private_chat_attachments_vault_id_uploader_device_id_fkey,
  add constraint private_chat_attachments_vault_id_uploader_device_id_fkey
    foreign key (vault_id, uploader_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_chat_envelopes
  drop constraint private_chat_envelopes_vault_id_recipient_device_id_fkey,
  add constraint private_chat_envelopes_vault_id_recipient_device_id_fkey
    foreign key (vault_id, recipient_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_chat_messages
  drop constraint private_chat_messages_vault_id_sender_device_id_fkey,
  add constraint private_chat_messages_vault_id_sender_device_id_fkey
    foreign key (vault_id, sender_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_diary_entries
  drop constraint private_diary_entries_vault_id_author_device_id_fkey,
  add constraint private_diary_entries_vault_id_author_device_id_fkey
    foreign key (vault_id, author_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_diary_envelopes
  drop constraint private_diary_envelopes_vault_id_recipient_device_id_fkey,
  add constraint private_diary_envelopes_vault_id_recipient_device_id_fkey
    foreign key (vault_id, recipient_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_pair_profiles
  drop constraint private_pair_profiles_vault_id_device_id_fkey,
  add constraint private_pair_profiles_vault_id_device_id_fkey
    foreign key (vault_id, device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_reading_progress
  drop constraint private_reading_progress_vault_id_first_opened_by_device_i_fkey,
  add constraint private_reading_progress_vault_id_first_opened_by_device_i_fkey
    foreign key (vault_id, first_opened_by_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_shared_records
  drop constraint private_shared_records_vault_id_owner_device_id_fkey,
  add constraint private_shared_records_vault_id_owner_device_id_fkey
    foreign key (vault_id, owner_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_signal_devices
  drop constraint private_signal_devices_vault_id_device_id_fkey,
  add constraint private_signal_devices_vault_id_device_id_fkey
    foreign key (vault_id, device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_vault_device_sync_state
  drop constraint private_vault_device_sync_state_vault_id_device_id_fkey,
  add constraint private_vault_device_sync_state_vault_id_device_id_fkey
    foreign key (vault_id, device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_vault_invitations
  drop constraint private_vault_invitations_vault_id_primary_device_id_fkey,
  add constraint private_vault_invitations_vault_id_primary_device_id_fkey
    foreign key (vault_id, primary_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;

alter table public.private_vault_pairing_requests
  drop constraint private_vault_pairing_requests_vault_id_primary_device_id_fkey,
  add constraint private_vault_pairing_requests_vault_id_primary_device_id_fkey
    foreign key (vault_id, primary_device_id)
    references public.private_vault_devices (vault_id, device_id)
    on delete cascade on update cascade;
