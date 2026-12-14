create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#647a70',
  created_at bigint not null,
  updated_at bigint not null,
  version bigint not null default 1,
  deleted_at timestamptz,
  primary key (owner_id, id)
);

create table if not exists public.decks (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  category_id text,
  color text not null,
  icon text not null,
  created_at bigint not null,
  updated_at bigint not null,
  last_studied_at bigint,
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  source_creator text,
  source_share_id text,
  version bigint not null default 1,
  deleted_at timestamptz,
  primary key (owner_id, id),
  foreign key (owner_id, category_id) references public.categories(owner_id, id) on delete set null (category_id)
);

create table if not exists public.flashcards (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  deck_id text not null,
  front text not null,
  back text not null,
  tags text[] not null default '{}',
  created_at bigint not null,
  updated_at bigint not null,
  due_at bigint not null,
  stability double precision not null default 0,
  stability_fast double precision not null default 0,
  difficulty double precision not null default 0,
  scheduled_days double precision not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  state integer not null default 0,
  last_review_at bigint,
  learning_step integer not null default 0,
  schedule_status text not null default 'new',
  version bigint not null default 1,
  deleted_at timestamptz,
  primary key (owner_id, id),
  foreign key (owner_id, deck_id) references public.decks(owner_id, id) on delete cascade
);

create table if not exists public.study_sessions (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  deck_id text not null,
  started_at bigint not null,
  completed_at bigint,
  cards_reviewed integer not null default 0,
  correct_count integer not null default 0,
  again_count integer not null default 0,
  hard_count integer not null default 0,
  good_count integer not null default 0,
  easy_count integer not null default 0,
  duration_ms bigint not null default 0,
  version bigint not null default 1,
  deleted_at timestamptz,
  primary key (owner_id, id),
  foreign key (owner_id, deck_id) references public.decks(owner_id, id) on delete cascade
);

create table if not exists public.review_logs (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null,
  deck_id text not null,
  rating smallint not null check (rating between 1 and 4),
  reviewed_at bigint not null,
  previous_due_at bigint not null,
  next_due_at bigint not null,
  review_duration_ms bigint not null default 0,
  previous_state integer not null,
  next_state integer not null,
  previous_difficulty double precision not null,
  next_difficulty double precision not null,
  previous_stability double precision not null,
  next_stability double precision not null,
  previous_card jsonb not null,
  next_card jsonb not null,
  version bigint not null default 1,
  deleted_at timestamptz,
  primary key (owner_id, id),
  foreign key (owner_id, card_id) references public.flashcards(owner_id, id) on delete cascade,
  foreign key (owner_id, deck_id) references public.decks(owner_id, id) on delete cascade
);

create table if not exists public.user_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  daily_goal integer not null default 20 check (daily_goal between 1 and 999),
  preferred_study_order text not null default 'due' check (preferred_study_order in ('due', 'random', 'newest')),
  swipe_gestures boolean not null default true,
  show_intervals boolean not null default true,
  updated_at bigint not null,
  version bigint not null default 1,
  deleted_at timestamptz
);

create table if not exists public.deck_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  deck_id text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (owner_id, deck_id) references public.decks(owner_id, id) on delete cascade
);

create table if not exists public.account_migrations (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  source_device_id text not null,
  counts jsonb not null,
  verified_at timestamptz not null default now()
);

create table if not exists public.sync_heads (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  last_seq bigint not null default 0
);

create table if not exists public.sync_events (
  owner_id uuid not null references auth.users(id) on delete cascade,
  seq bigint not null,
  entity_type text not null,
  entity_id text not null,
  version bigint not null,
  payload jsonb not null,
  deleted boolean not null default false,
  changed_at timestamptz not null default now(),
  primary key (owner_id, seq)
);

create index if not exists flashcards_owner_deck_idx on public.flashcards(owner_id, deck_id);
create index if not exists flashcards_owner_due_idx on public.flashcards(owner_id, due_at);
create index if not exists review_logs_owner_reviewed_idx on public.review_logs(owner_id, reviewed_at);
create index if not exists study_sessions_owner_started_idx on public.study_sessions(owner_id, started_at);
create index if not exists sync_events_owner_seq_idx on public.sync_events(owner_id, seq);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  return new;
end;
$$;

create or replace function public.emit_sync_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  row_data jsonb;
  row_owner uuid;
  row_id text;
  row_version bigint;
  row_deleted boolean;
  next_seq bigint;
begin
  if tg_op = 'DELETE' then
    row_data := to_jsonb(old);
  else
    row_data := to_jsonb(new);
  end if;
  row_owner := (row_data ->> 'owner_id')::uuid;
  row_id := coalesce(row_data ->> 'id', row_data ->> 'owner_id');
  row_version := coalesce((row_data ->> 'version')::bigint, 1);
  row_deleted := tg_op = 'DELETE' or row_data ->> 'deleted_at' is not null;

  if not exists (select 1 from auth.users u where u.id = row_owner) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  insert into public.sync_heads(owner_id, last_seq) values (row_owner, 1)
  on conflict (owner_id) do update set last_seq = public.sync_heads.last_seq + 1
  returning last_seq into next_seq;

  insert into public.sync_events(owner_id, seq, entity_type, entity_id, version, payload, deleted)
  values (row_owner, next_seq, tg_table_name, row_id, row_version, row_data, row_deleted);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.bump_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

create trigger categories_touch before update on public.categories for each row execute function public.touch_updated_at();
create trigger decks_touch before update on public.decks for each row execute function public.touch_updated_at();
create trigger flashcards_touch before update on public.flashcards for each row execute function public.touch_updated_at();
create trigger categories_version before update on public.categories for each row execute function public.bump_version();
create trigger decks_version before update on public.decks for each row execute function public.bump_version();
create trigger flashcards_version before update on public.flashcards for each row execute function public.bump_version();
create trigger study_sessions_version before update on public.study_sessions for each row execute function public.bump_version();
create trigger review_logs_version before update on public.review_logs for each row execute function public.bump_version();
create trigger settings_version before update on public.user_settings for each row execute function public.bump_version();

create trigger categories_sync after insert or update or delete on public.categories for each row execute function public.emit_sync_event();
create trigger decks_sync after insert or update or delete on public.decks for each row execute function public.emit_sync_event();
create trigger flashcards_sync after insert or update or delete on public.flashcards for each row execute function public.emit_sync_event();
create trigger sessions_sync after insert or update or delete on public.study_sessions for each row execute function public.emit_sync_event();
create trigger review_logs_sync after insert or update or delete on public.review_logs for each row execute function public.emit_sync_event();
create trigger settings_sync after insert or update or delete on public.user_settings for each row execute function public.emit_sync_event();

do $$
begin
  alter publication supabase_realtime add table public.sync_events;
exception
  when duplicate_object or undefined_object then null;
end $$;

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger auth_user_profile after insert on auth.users for each row execute function public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.decks enable row level security;
alter table public.flashcards enable row level security;
alter table public.review_logs enable row level security;
alter table public.study_sessions enable row level security;
alter table public.user_settings enable row level security;
alter table public.deck_shares enable row level security;
alter table public.account_migrations enable row level security;
alter table public.sync_heads enable row level security;
alter table public.sync_events enable row level security;

revoke all on public.profiles, public.categories, public.decks, public.flashcards, public.review_logs, public.study_sessions, public.user_settings, public.deck_shares, public.account_migrations, public.sync_heads, public.sync_events from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.categories, public.decks, public.flashcards, public.review_logs, public.study_sessions, public.user_settings, public.deck_shares, public.account_migrations to authenticated;
grant select on public.sync_heads, public.sync_events to authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','decks','flashcards','review_logs','study_sessions','user_settings','deck_shares','account_migrations','sync_heads','sync_events'] loop
    if t = 'profiles' then
      execute format('create policy own_select on public.%I for select to authenticated using (id = (select auth.uid()))', t);
      execute format('create policy own_insert on public.%I for insert to authenticated with check (id = (select auth.uid()))', t);
      execute format('create policy own_update on public.%I for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()))', t);
      execute format('create policy own_delete on public.%I for delete to authenticated using (id = (select auth.uid()))', t);
    elsif t = 'sync_heads' or t = 'sync_events' then
      execute format('create policy own_select on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
    else
      execute format('create policy own_select on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
      execute format('create policy own_insert on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', t);
      execute format('create policy own_update on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
      execute format('create policy own_delete on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', t);
    end if;
  end loop;
end $$;

create or replace function public.create_deck_share(p_deck_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  raw_token text;
  new_share_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.decks d where d.owner_id = auth.uid() and d.id = p_deck_id and d.deleted_at is null) then
    raise exception 'Deck not found';
  end if;
  raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.deck_shares(owner_id, deck_id, token_hash)
  values (auth.uid(), p_deck_id, encode(extensions.digest(raw_token, 'sha256'), 'hex'))
  returning id into new_share_id;
  return jsonb_build_object('id', new_share_id, 'token', raw_token);
end;
$$;

create or replace function public.revoke_deck_share(p_share_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.deck_shares set revoked_at = now()
  where id = p_share_id and owner_id = auth.uid() and revoked_at is null;
$$;

create or replace function public.get_shared_deck(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'deck', jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description, 'color', d.color, 'icon', d.icon),
    'creator', coalesce(p.display_name, ''),
    'shareId', s.id,
    'cards', coalesce((select jsonb_agg(jsonb_build_object('front', c.front, 'back', c.back, 'tags', c.tags) order by c.created_at)
      from public.flashcards c where c.owner_id = s.owner_id and c.deck_id = d.id and c.deleted_at is null), '[]'::jsonb)
  )
  from public.deck_shares s
  join public.decks d on d.owner_id = s.owner_id and d.id = s.deck_id
  left join public.profiles p on p.id = s.owner_id
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and s.revoked_at is null and d.deleted_at is null;
$$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.create_deck_share(text), public.revoke_deck_share(uuid), public.get_shared_deck(text), public.delete_my_account() from public, anon, authenticated;
grant execute on function public.create_deck_share(text), public.revoke_deck_share(uuid), public.delete_my_account() to authenticated;
grant execute on function public.get_shared_deck(text) to anon, authenticated;
revoke all on function public.touch_updated_at(), public.emit_sync_event(), public.bump_version(), public.create_profile_for_new_user() from public, anon, authenticated;
