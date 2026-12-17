-- EcoLoop Supabase starter schema
-- Run this in Supabase SQL Editor only after creating a new Supabase project.
-- This schema is a backend foundation; the current web UI runs in local DEMO MODE.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Eco User',
  role text not null default 'consumer' check (role in ('consumer','staff','admin')),
  points integer not null default 0 check (points >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  barcode text primary key,
  product_name text not null,
  brand text,
  packaging_description text,
  material text,
  packaging_weight_g numeric(10,2),
  data_source text not null default 'manual',
  confidence_label text not null default 'unverified',
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.collection_centres (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accepts_materials text[] not null default '{}',
  contact_phone text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.deposits (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  centre_id uuid references public.collection_centres(id),
  declared_items jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  accepted_material text,
  accepted_weight_kg numeric(10,3) check (accepted_weight_kg is null or accepted_weight_kg > 0),
  points_awarded integer not null default 0 check (points_awarded >= 0),
  created_at timestamptz not null default now(),
  verified_at timestamptz
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  deposit_id uuid unique references public.deposits(id),
  transaction_type text not null check (transaction_type in ('deposit_credit','reward_debit','adjustment')),
  points integer not null check (points <> 0),
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists deposits_user_id_created_at_idx on public.deposits(user_id, created_at desc);
create index if not exists transactions_user_id_created_at_idx on public.wallet_transactions(user_id, created_at desc);
create index if not exists centres_verified_idx on public.collection_centres(verified);

-- Create a profile automatically for each new authenticated user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', 'Eco User'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_ecoloop on auth.users;
create trigger on_auth_user_created_ecoloop
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Security-definer helper avoids recursive RLS checks against profiles.
create or replace function public.is_ecoloop_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('staff','admin')
  );
$;

-- RLS policies call this helper as the requesting API role.
-- Explicit grants are required when automatic API exposure is disabled.
revoke all on function public.is_ecoloop_staff() from public;
grant execute on function public.is_ecoloop_staff() to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.collection_centres enable row level security;
alter table public.deposits enable row level security;
alter table public.wallet_transactions enable row level security;

drop policy if exists "profile owner or staff can read profiles" on public.profiles;
create policy "profile owner or staff can read profiles"
on public.profiles for select to authenticated
using (id = auth.uid() or public.is_ecoloop_staff());

-- Do not let browser clients update role or points directly.
-- A future profile-edit RPC can safely update display_name only.
drop policy if exists "products are readable" on public.products;
create policy "products are readable"
on public.products for select to anon, authenticated using (true);

drop policy if exists "verified centres are readable" on public.collection_centres;
create policy "verified centres are readable"
on public.collection_centres for select to anon, authenticated
using (verified = true or public.is_ecoloop_staff());

drop policy if exists "owners and staff can read deposits" on public.deposits;
create policy "owners and staff can read deposits"
on public.deposits for select to authenticated
using (user_id = auth.uid() or public.is_ecoloop_staff());

drop policy if exists "consumers can create pending deposits" on public.deposits;
create policy "consumers can create pending deposits"
on public.deposits for insert to authenticated
with check (user_id = auth.uid() and status = 'pending' and points_awarded = 0);

-- No direct UPDATE/DELETE policy for deposits or wallet transactions.
-- Verification must go through the RPC below.
drop policy if exists "owners and staff can read wallet transactions" on public.wallet_transactions;
create policy "owners and staff can read wallet transactions"
on public.wallet_transactions for select to authenticated
using (user_id = auth.uid() or public.is_ecoloop_staff());

grant select on public.products, public.collection_centres to anon, authenticated;
grant select on public.profiles, public.deposits, public.wallet_transactions to authenticated;
revoke insert on public.deposits from authenticated;
grant insert (token, user_id, declared_items, status) on public.deposits to authenticated;

-- Staff verifies a pending deposit exactly once. Points have no cash value.
create or replace function public.verify_ecoloop_deposit(
  p_token text,
  p_material text,
  p_weight_kg numeric
)
returns table (deposit_id uuid, awarded_points integer, new_balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deposit public.deposits%rowtype;
  v_rate integer;
  v_points integer;
  v_balance integer;
begin
  if auth.uid() is null or not public.is_ecoloop_staff() then
    raise exception 'Only authorised collection-centre staff can verify deposits.';
  end if;
  if p_weight_kg is null or p_weight_kg <= 0 or p_weight_kg > 100 then
    raise exception 'Accepted weight must be between 0 and 100 kg.';
  end if;

  select * into v_deposit
  from public.deposits
  where token = p_token
  for update;

  if not found then raise exception 'Deposit token not found.'; end if;
  if v_deposit.status <> 'pending' then raise exception 'Deposit has already been processed.'; end if;

  v_rate := case p_material
    when 'PET' then 10
    when 'HDPE' then 12
    when 'Paper' then 6
    when 'Aluminium' then 18
    when 'Glass' then 5
    when 'Multilayer' then 2
    else null
  end;
  if v_rate is null then raise exception 'Unsupported material.'; end if;

  v_points := greatest(1, floor(p_weight_kg * v_rate)::integer);

  update public.deposits
  set status = 'verified',
      accepted_material = p_material,
      accepted_weight_kg = p_weight_kg,
      points_awarded = v_points,
      verified_at = now()
  where id = v_deposit.id;

  insert into public.wallet_transactions (user_id, deposit_id, transaction_type, points, description)
  values (v_deposit.user_id, v_deposit.id, 'deposit_credit', v_points, p_material || ' deposit verified');

  update public.profiles
  set points = points + v_points
  where id = v_deposit.user_id
  returning points into v_balance;

  return query select v_deposit.id, v_points, v_balance;
end;
$$;

revoke all on function public.verify_ecoloop_deposit(text, text, numeric) from public;
grant execute on function public.verify_ecoloop_deposit(text, text, numeric) to authenticated;

-- IMPORTANT:
-- Assign staff roles manually from a trusted Supabase SQL/admin session.
-- Never allow a public browser form to set profiles.role = 'staff'.
-- Example (replace with a real auth user's UUID):
-- update public.profiles set role = 'staff' where id = 'USER-UUID-HERE';


-- Consumers can change their display name only through this RPC.
create or replace function public.update_ecoloop_display_name(p_display_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if auth.uid() is null then
    raise exception 'Sign in before updating your profile.';
  end if;
  if p_display_name is null or length(trim(p_display_name)) < 1 or length(trim(p_display_name)) > 32 then
    raise exception 'Display name must contain 1 to 32 characters.';
  end if;

  update public.profiles
  set display_name = trim(p_display_name)
  where id = auth.uid()
  returning display_name into v_name;

  if v_name is null then
    raise exception 'Profile not found.';
  end if;
  return v_name;
end;
$$;

revoke all on function public.update_ecoloop_display_name(text) from public;
grant execute on function public.update_ecoloop_display_name(text) to authenticated;

-- Sample reward redemption runs atomically on the server; rewards have no cash value.
create or replace function public.redeem_ecoloop_reward(p_reward_id text)
returns table (points_deducted integer, new_balance integer, reward_title text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost integer;
  v_title text;
  v_balance integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in before redeeming a reward.';
  end if;

  case p_reward_id
    when 'seed-kit' then v_cost := 120; v_title := 'Community seed kit';
    when 'refill-pass' then v_cost := 250; v_title := 'Refill station pass';
    when 'green-badge' then v_cost := 80; v_title := 'Green contributor badge';
    else raise exception 'Unknown sample reward.';
  end case;

  select points into v_balance
  from public.profiles
  where id = auth.uid()
  for update;

  if not found then raise exception 'Profile not found.'; end if;
  if v_balance < v_cost then raise exception 'Not enough points for this reward.'; end if;

  update public.profiles
  set points = points - v_cost
  where id = auth.uid()
  returning points into v_balance;

  insert into public.wallet_transactions (user_id, transaction_type, points, description)
  values (auth.uid(), 'reward_debit', -v_cost, 'Redeemed: ' || v_title);

  return query select v_cost, v_balance, v_title;
end;
$$;

revoke all on function public.redeem_ecoloop_reward(text) from public;
grant execute on function public.redeem_ecoloop_reward(text) to authenticated;
