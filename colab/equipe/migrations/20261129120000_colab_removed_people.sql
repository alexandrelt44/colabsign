-- [colab] PRD-1111: people ColabOS took out of the team (COLABSIGN.md,
-- "Equipe do ColabOS"). A row here means no new session for the account
-- (src/lib/colab/session-gate.ts). The account and its envelopes stay.
create table if not exists public.colab_removed_people (
  user_id text primary key references public."user"(id) on delete cascade,
  removed_at bigint not null,
  removed_by text,
  previous_role text not null
);
