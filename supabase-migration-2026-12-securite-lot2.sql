-- Migration Elekka — décembre 2026 — sécurité, lot 2
-- À exécuter une fois dans Supabase AVANT de mettre en ligne le code du lot 2.
-- Uniquement des ajouts : le site actuel continue de fonctionner sans changement.

-- 1. Numéros de commande tirés d'une séquence (plus de doublon possible) — B4
--    Le code actuel donnerait FACT-ELK-013 à la prochaine commande : on reprend à 13.
create sequence if not exists public.order_number_seq start 13;
revoke all on sequence public.order_number_seq from public, anon, authenticated;

create or replace function public.next_order_number()
returns text
language sql
security definer
set search_path = public
as $$
  select 'FACT-ELK-' || lpad(nextval('public.order_number_seq')::text, 3, '0');
$$;
revoke all on function public.next_order_number() from public, anon, authenticated;

create unique index if not exists orders_order_number_unique
  on public.orders (order_number) where order_number is not null;

-- 2. Un paiement ne crée qu'une commande — M9
create unique index if not exists orders_stripe_session_unique
  on public.orders (stripe_session_id) where stripe_session_id is not null;
alter table public.orders add column if not exists paypal_order_id text;
create unique index if not exists orders_paypal_order_unique
  on public.orders (paypal_order_id) where paypal_order_id is not null;

-- 3. Codes promo réservés pendant le paiement — M3
--    Une réservation compte comme une utilisation tant qu'elle n'a pas expiré.
--    ref = code + client (compte ou e-mail) : un client qui relance son paiement
--    garde sa réservation au lieu d'en créer une seconde.
--    session_ref = paiement Stripe ou PayPal en cours pour cette réservation.
create table if not exists public.promo_reservations (
  ref         text primary key,
  code        text not null,
  session_ref text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.promo_reservations enable row level security;
revoke all on table public.promo_reservations from anon, authenticated;
create index if not exists promo_reservations_code_idx on public.promo_reservations (code, expires_at);

-- Réserve un code pour un paiement en cours. Renvoie false si le code est épuisé.
create or replace function public.reserve_promo(p_code text, p_ref text, p_minutes integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_promo public.promo_codes%rowtype;
  v_held  integer;
begin
  select * into v_promo from public.promo_codes
   where code = upper(trim(p_code)) and active
   for update;
  if not found then return false; end if;
  if v_promo.valid_until is not null and v_promo.valid_until < now() then return false; end if;

  delete from public.promo_reservations where expires_at < now() - interval '1 day';

  if v_promo.max_uses is not null then
    select count(*) into v_held from public.promo_reservations
     where code = v_promo.code and expires_at > now() and ref <> p_ref;
    if v_promo.used_count + v_held >= v_promo.max_uses then return false; end if;
  end if;

  insert into public.promo_reservations (ref, code, expires_at)
  values (p_ref, v_promo.code, now() + make_interval(mins => p_minutes))
  on conflict (ref) do update set code = excluded.code, expires_at = excluded.expires_at;
  return true;
end;
$$;

-- Paiement réussi : transforme la réservation en utilisation. Renvoie false si le code
-- était épuisé entre-temps (réservation expirée et code repris par quelqu'un d'autre).
create or replace function public.consume_promo(p_code text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  perform 1 from public.promo_codes where code = upper(trim(p_code)) for update;
  delete from public.promo_reservations where ref = p_ref;
  update public.promo_codes
     set used_count = used_count + 1
   where code = upper(trim(p_code))
     and (max_uses is null or used_count < max_uses)
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;

-- Paiement abandonné ou refusé : libère la réservation, sauf si un paiement plus récent la détient.
create or replace function public.release_promo(p_ref text, p_session text default null)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.promo_reservations
   where ref = p_ref
     and (p_session is null or session_ref is null or session_ref = p_session);
$$;

-- Annule une utilisation décomptée (paiement finalement refusé).
create or replace function public.decrement_promo_usage(p_code text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.promo_codes set used_count = greatest(used_count - 1, 0)
   where code = upper(trim(p_code));
$$;

revoke all on function public.reserve_promo(text, text, integer) from public, anon, authenticated;
revoke all on function public.consume_promo(text, text) from public, anon, authenticated;
revoke all on function public.release_promo(text, text) from public, anon, authenticated;
revoke all on function public.decrement_promo_usage(text) from public, anon, authenticated;

-- 4. Limite d'envoi par visiteur (adresse IP chiffrée, jamais stockée en clair) — M4, M5
create table if not exists public.rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  hits         integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;

-- Renvoie true si l'appel est autorisé, false si la limite est atteinte.
create or replace function public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;
revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;

-- 5. Le client ne peut plus choisir son code de parrainage — B5
--    Il garde le droit de modifier son nom, son téléphone et son adresse.
revoke insert, update on table public.profiles from anon, authenticated;
grant insert (id, first_name, last_name, phone, address_line1, address_line2, city, postal_code, country, updated_at)
  on table public.profiles to authenticated;
grant update (id, first_name, last_name, phone, address_line1, address_line2, city, postal_code, country, updated_at)
  on table public.profiles to authenticated;
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
