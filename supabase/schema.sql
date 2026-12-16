-- Monster Hunter Guild starter schema
-- Run this entire file in Supabase SQL Editor.
-- After creating your account, promote it to administrator using the SQL at the bottom.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'player' check (role in ('player','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  hr_xp integer not null default 0 check (hr_xp >= 0),
  health integer not null default 200 check (health between 0 and 200),
  stamina integer not null default 200 check (stamina between 0 and 200),
  created_at timestamptz not null default now()
);

create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slot text not null check (slot in ('Head','Chest','Hands','Legs','Feet','Weapon')),
  unlock_hr integer not null default 1 check (unlock_hr >= 1),
  rarity integer not null default 1 check (rarity between 1 and 12),
  defense integer not null default 0,
  res_fire integer not null default 0,
  res_water integer not null default 0,
  res_thunder integer not null default 0,
  res_ice integer not null default 0,
  res_dragon integer not null default 0,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.item_skills (
  item_id uuid not null references public.items(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  primary key(item_id, skill_id)
);

create table if not exists public.quests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  hr_points integer not null default 100 check (hr_points > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.quest_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  quest_id uuid not null references public.quests(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  approved_at timestamptz
);

create table if not exists public.character_equipment (
  character_id uuid not null references public.characters(id) on delete cascade,
  slot text not null check (slot in ('Head','Chest','Hands','Legs','Feet','Weapon')),
  item_id uuid not null references public.items(id) on delete restrict,
  primary key(character_id, slot)
);

create or replace function public.is_guild_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin'); $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.profiles(id,email) values(new.id,new.email)
  on conflict(id) do update set email=excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- HR points are awarded only when an administrator approves a quest.
create or replace function public.award_quest_points()
returns trigger language plpgsql security definer set search_path=public
as $$
declare points integer;
begin
  if old.status <> 'approved' and new.status = 'approved' then
    select hr_points into points from public.quests where id=new.quest_id;
    update public.characters set hr_xp=hr_xp+coalesce(points,0)
      where id=new.character_id and user_id=new.user_id;
    new.approved_at=coalesce(new.approved_at,now());
  end if;
  return new;
end;
$$;
drop trigger if exists quest_approved_awards_points on public.quest_completions;
create trigger quest_approved_awards_points before update of status on public.quest_completions
for each row execute procedure public.award_quest_points();

-- Secure catalogue function: players receive only items unlocked by the character they own.
create or replace function public.get_unlocked_items(p_character_id uuid)
returns table (
  id uuid, name text, slot text, unlock_hr integer, rarity integer, defense integer,
  res_fire integer, res_water integer, res_thunder integer, res_ice integer,
  res_dragon integer, description text
)
language plpgsql stable security definer set search_path=public
as $$
declare current_hr integer;
begin
  select 1 + floor(c.hr_xp::numeric / 100)::integer into current_hr
  from public.characters c
  where c.id=p_character_id and (c.user_id=auth.uid() or public.is_guild_admin());
  if current_hr is null then raise exception 'Character not found or access denied'; end if;
  return query
    select i.id,i.name,i.slot,i.unlock_hr,i.rarity,i.defense,
      i.res_fire,i.res_water,i.res_thunder,i.res_ice,i.res_dragon,i.description
    from public.items i
    where i.active=true and i.unlock_hr<=current_hr
    order by i.unlock_hr,i.rarity,i.name;
end;
$$;

alter table public.profiles enable row level security;
alter table public.characters enable row level security;
alter table public.skills enable row level security;
alter table public.items enable row level security;
alter table public.item_skills enable row level security;
alter table public.quests enable row level security;
alter table public.quest_completions enable row level security;
alter table public.character_equipment enable row level security;

create policy "profiles read own or admin" on public.profiles for select using (id=auth.uid() or public.is_guild_admin());
create policy "profiles admin update" on public.profiles for update using (public.is_guild_admin()) with check (public.is_guild_admin());

create policy "characters own read" on public.characters for select using (user_id=auth.uid() or public.is_guild_admin());
create policy "characters own insert" on public.characters for insert with check (user_id=auth.uid());
create policy "characters own update" on public.characters for update using (user_id=auth.uid() or public.is_guild_admin()) with check (user_id=auth.uid() or public.is_guild_admin());
create policy "characters own delete" on public.characters for delete using (user_id=auth.uid() or public.is_guild_admin());

create policy "skills visible to signed in users" on public.skills for select using (auth.uid() is not null);
create policy "admin manages skills" on public.skills for all using (public.is_guild_admin()) with check (public.is_guild_admin());

create policy "admin manages items" on public.items for all using (public.is_guild_admin()) with check (public.is_guild_admin());
create policy "signed in users read item skills" on public.item_skills for select using (auth.uid() is not null);
create policy "admin manages item skills" on public.item_skills for all using (public.is_guild_admin()) with check (public.is_guild_admin());
create policy "admin reads all items" on public.items for select using (public.is_guild_admin());
create policy "players read items unlocked by their hunters" on public.items for select using (active=true and exists(select 1 from public.characters c where c.user_id=auth.uid() and unlock_hr <= 1+floor(c.hr_xp::numeric/100)::integer));

create policy "active quests visible" on public.quests for select using (active=true or public.is_guild_admin());
create policy "admin manages quests" on public.quests for all using (public.is_guild_admin()) with check (public.is_guild_admin());

create policy "own quest submissions read" on public.quest_completions for select using (user_id=auth.uid() or public.is_guild_admin());
create policy "own quest submissions create" on public.quest_completions for insert
with check (
  user_id=auth.uid()
  and status='pending'
  and exists(select 1 from public.characters c where c.id=character_id and c.user_id=auth.uid())
  and exists(select 1 from public.quests q where q.id=quest_id and q.active=true)
);
create policy "admin approves quests" on public.quest_completions for update using (public.is_guild_admin()) with check (public.is_guild_admin());

create policy "own equipment read" on public.character_equipment for select using (
  exists(select 1 from public.characters c where c.id=character_id and (c.user_id=auth.uid() or public.is_guild_admin()))
);
create policy "own equipment add" on public.character_equipment for insert with check (
  exists(select 1 from public.characters c where c.id=character_id and (c.user_id=auth.uid() or public.is_guild_admin()))
  and exists(select 1 from public.items i join public.characters c on c.id=character_id
    where i.id=item_id and i.active=true and i.unlock_hr <= 1+floor(c.hr_xp::numeric/100)::integer)
);
create policy "own equipment remove" on public.character_equipment for delete using (
  exists(select 1 from public.characters c where c.id=character_id and (c.user_id=auth.uid() or public.is_guild_admin()))
);

grant execute on function public.get_unlocked_items(uuid) to authenticated;

-- IMPORTANT: create your own account first, then run this once with your signup email:
-- update public.profiles set role='admin' where email='YOUR_EMAIL_ADDRESS';
