-- Migration Elekka — décembre 2026 — sécurité, lot 3
-- À exécuter une fois dans Supabase, juste avant la mise en ligne du lot 3.

-- 1. Supprimer un compte ne supprime plus ses commandes (pièces comptables) — B10
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.orders add constraint orders_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- 2. Liens d'avis et parrainages : ces colonnes attendaient un nombre alors que les
--    commandes ont un identifiant uuid. Chaque enregistrement échouait (liens d'avis morts).
--    S'arrête sans rien changer si une valeur existe déjà.
do $do$
begin
  if exists (select 1 from public.review_tokens where order_id is not null)
     or exists (select 1 from public.referrals where referee_order_id is not null) then
    raise exception 'Valeurs existantes dans order_id : conversion annulée';
  end if;
end
$do$;
alter table public.review_tokens alter column order_id type uuid using null::uuid;
alter table public.referrals alter column referee_order_id type uuid using null::uuid;
-- Une commande ne récompense un parrain qu'une fois
create unique index if not exists referrals_order_unique
  on public.referrals (referee_order_id) where referee_order_id is not null;

-- 3. Droits réduits au strict nécessaire — B13
--    Le navigateur ne lit que quatre tables, connecté ; le reste passe par le serveur.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select on public.orders to authenticated;
grant select on public.user_promotions to authenticated;
grant select on public.profiles to authenticated;
grant insert (id, first_name, last_name, phone, address_line1, address_line2, city, postal_code, country, updated_at)
  on public.profiles to authenticated;
grant update (id, first_name, last_name, phone, address_line1, address_line2, city, postal_code, country, updated_at)
  on public.profiles to authenticated;
-- Les prochaines tables et fonctions naîtront fermées : prévoir un GRANT si le navigateur doit y accéder
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- 4. Fonctions internes — B13
alter function public.handle_new_user() set search_path = public;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
