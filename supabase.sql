-- Consilium (ESCLD) : base de données Supabase (un projet réservé à Consilium).
-- À coller en entier dans SQL Editor, puis Run. Peut être relancé sans perdre les données.
-- Principe : les tables sont fermées à tous. Le site ne passe que par les fonctions
-- ci-dessous, et chacune vérifie qui appelle.

create table if not exists public.asm_settings (key text primary key, value text not null);
create table if not exists public.asm_delegations (
  id bigint generated always as identity primary key, name text not null unique);
alter table public.asm_delegations drop column if exists code; -- anciens codes d’inscription
-- Carte : pays représenté par une délégation (code à trois lettres, un pays par délégation).
alter table public.asm_delegations add column if not exists country text;
create unique index if not exists asm_one_country on public.asm_delegations (country);
create table if not exists public.asm_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade, name text not null,
  delegation_id bigint references public.asm_delegations(id),
  role text not null check (role in ('bureau','porte-parole','emissaire','juriste')));
-- Appartenir au Bureau est à part du siège : un membre du Bureau peut aussi siéger dans une délégation.
alter table public.asm_profiles add column if not exists is_bureau boolean not null default false;
update public.asm_profiles set is_bureau = true where role = 'bureau';
-- Droits d’un membre du Bureau ; vide (null) : tous les droits, y compris nommer au Bureau.
alter table public.asm_profiles add column if not exists permissions text[];
-- Trois sièges par délégation, un par rôle. Les rôles n'ouvrent aucun droit différent.
create unique index if not exists asm_one_seat on public.asm_profiles (delegation_id, role) where delegation_id is not null;
-- Les seules adresses qui peuvent entrer : le Bureau en inscrit une par siège.
create table if not exists public.asm_invites (
  email text primary key, delegation_id bigint not null references public.asm_delegations(id),
  role text not null check (role in ('porte-parole','emissaire','juriste')), unique (delegation_id, role));
-- Personnalisation choisie par le Bureau : emoji, intitulé du rôle et couleur.
alter table public.asm_invites add column if not exists emoji text, add column if not exists title text, add column if not exists color text;
create table if not exists public.asm_attempts (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create table if not exists public.asm_documents (
  id bigint generated always as identity primary key, title text not null, body text not null,
  closed boolean not null default false, at timestamptz not null default now());
create table if not exists public.asm_parties (
  document_id bigint not null references public.asm_documents(id), delegation_id bigint not null references public.asm_delegations(id),
  decision text check (decision in ('signe','refuse')), reason text, at timestamptz,
  primary key (document_id, delegation_id));
create table if not exists public.asm_votes (
  document_id bigint not null references public.asm_documents(id), delegation_id bigint not null references public.asm_delegations(id),
  user_id uuid not null references public.asm_profiles(user_id) on delete cascade,
  choice text not null check (choice in ('signe','refuse')), reason text not null,
  primary key (document_id, user_id));
-- Un document se signe ou se refuse ; un vote se tranche à pour, contre ou abstention.
alter table public.asm_documents add column if not exists kind text not null default 'signature' check (kind in ('signature','vote'));
alter table public.asm_parties drop constraint if exists asm_parties_decision_check;
alter table public.asm_parties add constraint asm_parties_decision_check check (decision in ('signe','refuse','abstention'));
alter table public.asm_votes drop constraint if exists asm_votes_choice_check;
alter table public.asm_votes add constraint asm_votes_choice_check check (choice in ('signe','refuse','abstention'));
-- Dates limites et amendements (un amendement est un vote rattaché à un document).
alter table public.asm_documents add column if not exists deadline timestamptz;
alter table public.asm_documents add column if not exists parent_id bigint references public.asm_documents(id);
alter table public.asm_documents add column if not exists adopted boolean;
alter table public.asm_documents drop constraint if exists asm_documents_kind_check;
alter table public.asm_documents add constraint asm_documents_kind_check check (kind in ('signature','vote','amendement'));
alter table public.asm_profiles add column if not exists notify boolean not null default true;
create table if not exists public.asm_events (
  id bigint generated always as identity primary key, title text not null, body text not null, country text,
  deadline timestamptz, closed boolean not null default false, at timestamptz not null default now());
create table if not exists public.asm_alliances (
  id bigint generated always as identity primary key, name text not null, color text not null, at timestamptz not null default now());
create table if not exists public.asm_alliance_members (
  alliance_id bigint not null references public.asm_alliances(id) on delete cascade,
  delegation_id bigint not null references public.asm_delegations(id) on delete cascade,
  status text not null check (status in ('invitee','membre')), shown boolean not null default false,
  primary key (alliance_id, delegation_id));
-- Décisions d'une délégation en attente d'un deuxième membre.
create table if not exists public.asm_motions (
  id bigint generated always as identity primary key, delegation_id bigint not null references public.asm_delegations(id) on delete cascade,
  action text not null, payload jsonb not null, user_id uuid not null references public.asm_profiles(user_id) on delete cascade,
  at timestamptz not null default now(), unique (delegation_id, action, payload));
-- Dernier message lu par chaque membre, pour chaque délégation correspondante.
create table if not exists public.asm_reads (
  user_id uuid not null references public.asm_profiles(user_id) on delete cascade,
  other_id bigint not null references public.asm_delegations(id) on delete cascade, last_id bigint not null,
  primary key (user_id, other_id));
-- Logs d'activité, lus par le Bureau disposant de tous les droits. Sans contenu de message ni vote individuel.
create table if not exists public.asm_logs (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  user_id uuid, delegation text, action text not null, detail text);
create table if not exists public.asm_outbox (
  id bigint generated always as identity primary key, user_id uuid not null references public.asm_profiles(user_id) on delete cascade,
  subject text not null, path text not null, at timestamptz not null default now(), sent_at timestamptz);
insert into public.asm_settings (key, value) values ('notify_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (key) do nothing;
create table if not exists public.asm_news (
  id bigint generated always as identity primary key, title text not null, summary text not null, url text not null, source text not null,
  closed boolean not null default false, at timestamptz not null default now());
-- Carte : pays concerné par un dossier.
alter table public.asm_news add column if not exists country text;
create table if not exists public.asm_positions (
  id bigint generated always as identity primary key, news_id bigint not null references public.asm_news(id),
  delegation_id bigint not null references public.asm_delegations(id),
  stance text not null check (stance in ('salue','deplore','condamne','inquiete','prend-acte')), body text not null,
  version int not null default 1, user_id uuid references public.asm_profiles(user_id) on delete set null,
  adopted_at timestamptz, unique (news_id, delegation_id));
create table if not exists public.asm_messages (
  id bigint generated always as identity primary key, from_id bigint not null references public.asm_delegations(id),
  to_id bigint not null references public.asm_delegations(id), user_id uuid references public.asm_profiles(user_id) on delete set null,
  body text not null, at timestamptz not null default now());
create table if not exists public.asm_debates (
  id bigint generated always as identity primary key, title text not null, body text not null,
  closed boolean not null default false, at timestamptz not null default now());
create table if not exists public.asm_speeches (
  id bigint generated always as identity primary key, debate_id bigint not null references public.asm_debates(id),
  user_id uuid references public.asm_profiles(user_id) on delete set null, delegation_id bigint references public.asm_delegations(id),
  stance text not null check (stance in ('pour','contre','neutre','presidence')), body text not null, at timestamptz not null default now());
create table if not exists public.asm_resources (
  id bigint generated always as identity primary key, delegation_id bigint references public.asm_delegations(id),
  title text not null, body text not null, url text not null, file_name text, file_data text,
  user_id uuid references public.asm_profiles(user_id) on delete set null, at timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['settings','delegations','profiles','attempts','invites','documents','parties','votes','news','positions','messages','debates','speeches','resources','events','alliances','alliance_members','outbox','motions','reads','logs'] loop
    execute format('alter table public.asm_%s enable row level security', t);
    execute format('revoke all on public.asm_%s from anon, authenticated', t);
  end loop;
end $$;

-- ---- Outils internes ----
create or replace function public.asm_code() returns text language sql volatile as
$$ select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) $$;

insert into public.asm_settings values ('bureau_code', public.asm_code()) on conflict (key) do nothing;

create or replace function public.asm_text(p_value text, p_label text, p_max int, p_optional boolean default false)
returns text language plpgsql immutable as $$
declare v text := btrim(coalesce(p_value, ''), E' \t\r\n');
begin
  if v = '' and not p_optional then raise exception '% : champ obligatoire.', p_label; end if;
  if length(v) > p_max then raise exception '% : % caractères au maximum.', p_label, p_max; end if;
  return v;
end $$;

-- Le profil de la personne connectée. p_kind : 'membre' (tout membre), 'bureau' ou 'delegation'.
create or replace function public.asm_can(p public.asm_profiles, p_permission text)
returns boolean language sql immutable as $$
  select p.is_bureau and (p.permissions is null or p_permission = any (p.permissions))
$$;

create or replace function public.asm_who(p_kind text default 'membre')
returns public.asm_profiles language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles;
begin
  select * into p from asm_profiles where user_id = auth.uid();
  if not found then raise exception 'Réservé aux membres du Consilium.'; end if;
  if p_kind = 'bureau' and not p.is_bureau then raise exception 'Réservé au Bureau.'; end if;
  if p_kind = 'president' and not (p.is_bureau and p.permissions is null) then raise exception 'Réservé au Bureau disposant de tous les droits.'; end if;
  if p_kind in ('delegations','acces','dossiers','votes','debats','ressources') and not asm_can(p, p_kind) then
    raise exception 'Réservé au Bureau : vous n’avez pas ce droit.';
  end if;
  if p_kind = 'delegation' and p.delegation_id is null then raise exception 'Réservé aux membres d’une délégation.'; end if;
  return p;
end $$;

-- ---- Comptes ----
-- Entrée : le Bureau avec son code ; un membre si son adresse confirmée figure dans la liste du Bureau.
-- Renvoie {"error": …} au lieu de lever une erreur, pour que la tentative reste comptée.
drop function if exists public.asm_join(text, text, text);
create or replace function public.asm_join(p_name text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_name text := asm_text(p_name, 'Nom', 60); v_code text := upper(btrim(coalesce(p_code, ''))); i public.asm_invites;
begin
  if auth.uid() is null then raise exception 'Veuillez vous connecter.'; end if;
  if exists (select 1 from asm_profiles where user_id = auth.uid()) then return '{}'; end if;
  if v_code <> '' then
    if (select count(*) from asm_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
      return jsonb_build_object('error', 'Trop de tentatives. Réessayez dans une heure.');
    end if;
    if v_code is distinct from (select value from asm_settings where key = 'bureau_code') then
      insert into asm_attempts (user_id) values (auth.uid());
      return jsonb_build_object('error', 'Code du Bureau inconnu.');
    end if;
    insert into asm_profiles (user_id, name, delegation_id, role, is_bureau) values (auth.uid(), v_name, null, 'bureau', true);
    return '{}';
  end if;
  select x.* into i from asm_invites x join auth.users u on x.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null for update of x;
  if not found then return jsonb_build_object('error', 'Votre adresse n’est pas autorisée : contactez le Bureau.'); end if;
  if exists (select 1 from asm_profiles where delegation_id = i.delegation_id and role = i.role) then
    return jsonb_build_object('error', 'Ce siège est encore occupé : contactez le Bureau.');
  end if;
  insert into asm_profiles (user_id, name, delegation_id, role) values (auth.uid(), v_name, i.delegation_id, i.role);
  return '{}';
end $$;

create or replace function public.asm_me()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles;
begin
  select * into p from asm_profiles where user_id = auth.uid();
  if not found then return jsonb_build_object('user', null); end if;
  return jsonb_build_object(
    'user', jsonb_build_object('name', p.name, 'role', p.role, 'delegationId', p.delegation_id, 'bureau', p.is_bureau, 'permissions', p.permissions, 'notify', p.notify),
    'delegations', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'country', country) order by name), '[]') from asm_delegations),
    'styles', (select coalesce(jsonb_agg(jsonb_build_object('delegationId', delegation_id, 'role', role, 'emoji', emoji, 'title', title, 'color', color)), '[]')
      from asm_invites where coalesce(emoji, title, color) is not null),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'role', role) order by role, name), '[]') from asm_profiles where delegation_id = p.delegation_id));
end $$;

-- Suppression du compte : les textes déjà publiés restent, sans le nom de leur auteur.
create or replace function public.asm_delete_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Veuillez vous connecter.'; end if;
  delete from asm_invites where email = (select lower(email) from auth.users where id = auth.uid());
  delete from auth.users where id = auth.uid();
end $$;

-- ---- Documents et signatures ----
create or replace function public.asm_documents_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'title', d.title, 'body', d.body, 'closed', d.closed or coalesce(d.deadline < now(), false),
    'deadline', d.deadline, 'parentId', d.parent_id, 'adopted', d.adopted,
    'parties', (select coalesce(jsonb_agg(jsonb_build_object('delegationId', x.delegation_id, 'delegation', g.name, 'decision', x.decision,
        'reason', x.reason, 'at', x.at) order by g.name), '[]')
      from asm_parties x join asm_delegations g on g.id = x.delegation_id where x.document_id = d.id),
    -- Les votes internes ne sont visibles que de la délégation concernée.
    'votes', (select coalesce(jsonb_agg(jsonb_build_object('author', u.name, 'role', u.role, 'choice', v.choice, 'reason', v.reason, 'mine', v.user_id = p.user_id) order by u.name), '[]')
      from asm_votes v join asm_profiles u on u.user_id = v.user_id and u.delegation_id = v.delegation_id
      where v.document_id = d.id and v.delegation_id = p.delegation_id)
    ) order by d.id desc), '[]') from asm_documents d);
end $$;

drop function if exists public.asm_create_document(text, text, jsonb);
drop function if exists public.asm_create_document(text, text, jsonb, text);
create or replace function public.asm_create_document(p_title text, p_body text, p_delegations jsonb, p_kind text default 'signature', p_deadline timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform asm_who('votes');
  if coalesce(jsonb_array_length(p_delegations), 0) = 0 then raise exception 'Choisissez au moins une délégation.'; end if;
  if p_kind is null or p_kind not in ('signature','vote') then raise exception 'Type invalide.'; end if;
  if p_deadline <= now() then raise exception 'La date limite doit être à venir.'; end if;
  insert into asm_documents (title, body, kind, deadline) values (asm_text(p_title, 'Titre', 160), asm_text(p_body, 'Texte', 20000), p_kind, p_deadline) returning id into v_id;
  insert into asm_parties (document_id, delegation_id) select distinct v_id, value::bigint from jsonb_array_elements_text(p_delegations);
  return jsonb_build_object('id', v_id);
end $$;

-- Chaque membre vote ; à deux voix identiques, la délégation s'est prononcée, définitivement.
create or replace function public.asm_vote(p_document bigint, p_choice text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation'); v_closed boolean; v_kind text; v_reason text; v_decision text;
begin
  select closed or coalesce(deadline < now(), false), kind into v_closed, v_kind from asm_documents where id = p_document for share;
  if v_closed is null then raise exception 'Document introuvable.'; end if;
  if v_closed then raise exception '%', case v_kind when 'signature' then 'La signature de ce document est close.' else 'Ce vote est clos.' end; end if;
  if v_kind = 'signature' and exists (select 1 from asm_documents where parent_id = p_document and not closed) then
    raise exception 'Un amendement est en cours : la signature attend son résultat.';
  end if;
  if p_choice is null or not (p_choice in ('signe','refuse') or (v_kind <> 'signature' and p_choice = 'abstention')) then raise exception 'Vote invalide.'; end if;
  v_reason := asm_text(p_reason, 'Motif', 1000, not (v_kind = 'signature' and p_choice = 'refuse'));
  select decision into v_decision from asm_parties where document_id = p_document and delegation_id = p.delegation_id for update;
  if not found then raise exception 'Votre délégation n’est pas partie à ce document.'; end if;
  if v_decision is not null then raise exception 'Votre délégation s’est déjà prononcée : la décision est définitive.'; end if;
  insert into asm_votes values (p_document, p.delegation_id, p.user_id, p_choice, v_reason)
    on conflict (document_id, user_id) do update set delegation_id = excluded.delegation_id, choice = excluded.choice, reason = excluded.reason;
  if (select count(*) from asm_votes v join asm_profiles u on u.user_id = v.user_id and u.delegation_id = v.delegation_id
      where v.document_id = p_document and v.delegation_id = p.delegation_id and v.choice = p_choice) >= 2 then
    update asm_parties set decision = p_choice, at = now(),
      reason = (select string_agg(distinct nullif(reason, ''), E'\n') from asm_votes
                where document_id = p_document and delegation_id = p.delegation_id and choice = p_choice)
      where document_id = p_document and delegation_id = p.delegation_id;
    if v_kind = 'amendement' and not exists (select 1 from asm_parties where document_id = p_document and decision is null) then
      perform asm_apply(p_document);
    end if;
  end if;
end $$;

-- Rien n'engage une délégation sans deux de ses membres : la première demande est mise en attente,
-- la même demande par un autre membre l'exécute.
create or replace function public.asm_agreed(p public.asm_profiles, p_action text, p_payload jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(p.delegation_id);
  delete from asm_motions m where m.delegation_id = p.delegation_id
    and not exists (select 1 from asm_profiles u where u.user_id = m.user_id and u.delegation_id = m.delegation_id);
  if exists (select 1 from asm_motions where delegation_id = p.delegation_id and action = p_action and payload = p_payload and user_id <> p.user_id) then
    delete from asm_motions where delegation_id = p.delegation_id and action = p_action and payload = p_payload;
    return true;
  end if;
  insert into asm_motions (delegation_id, action, payload, user_id) values (p.delegation_id, p_action, p_payload, p.user_id)
    on conflict (delegation_id, action, payload) do nothing;
  perform asm_notify(p.delegation_id, 'Une décision de votre délégation attend un deuxième accord',
    case when p_action = 'amend' then '#/documents/' || (p_payload->>'document') else '#/alliances' end);
  return false;
end $$;

create or replace function public.asm_motions_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'action', m.action, 'payload', m.payload,
      'author', u.name, 'role', u.role, 'mine', m.user_id = p.user_id) order by m.id), '[]')
    from asm_motions m join asm_profiles u on u.user_id = m.user_id and u.delegation_id = m.delegation_id
    where m.delegation_id = p.delegation_id);
end $$;

-- N'importe quel membre de la délégation peut écarter une demande en attente.
create or replace function public.asm_drop_motion(p_motion bigint)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  delete from asm_motions where id = p_motion and delegation_id = p.delegation_id;
end $$;

-- Clore un amendement : il remplace le texte s'il a plus de « pour » que de « contre ».
create or replace function public.asm_apply(p_document bigint)
returns void language plpgsql security definer set search_path = public as $$
declare d public.asm_documents; v_yes boolean;
begin
  select * into d from asm_documents where id = p_document and kind = 'amendement' and not closed for update;
  if not found then return; end if;
  select count(*) filter (where decision = 'signe') > count(*) filter (where decision = 'refuse') into v_yes
    from asm_parties where document_id = d.id;
  update asm_documents set closed = true, adopted = v_yes where id = d.id;
  if v_yes then
    update asm_documents set body = d.body where id = d.parent_id;
    delete from asm_votes where document_id = d.parent_id; -- le texte a changé : on revote
  end if;
end $$;

create or replace function public.asm_amend(p_document bigint, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation'); d public.asm_documents; v_id bigint; v_body text := asm_text(p_body, 'Texte', 20000);
begin
  select * into d from asm_documents where id = p_document and kind = 'signature' for update;
  if not found then raise exception 'Document introuvable.'; end if;
  if d.closed or coalesce(d.deadline < now(), false) then raise exception 'La signature de ce document est close.'; end if;
  if not exists (select 1 from asm_parties where document_id = d.id and delegation_id = p.delegation_id) then raise exception 'Votre délégation n’est pas partie à ce document.'; end if;
  if exists (select 1 from asm_parties where document_id = d.id and decision is not null) then raise exception 'Trop tard : une délégation s’est déjà prononcée sur ce texte.'; end if;
  if exists (select 1 from asm_documents where parent_id = d.id and not closed) then raise exception 'Un amendement est déjà en cours.'; end if;
  if v_body = d.body then raise exception 'Le texte proposé est identique.'; end if;
  if not asm_agreed(p, 'amend', jsonb_build_object('document', p_document, 'body', v_body)) then return jsonb_build_object('pending', true); end if;
  delete from asm_motions where delegation_id = p.delegation_id and action = 'amend' and (payload->>'document')::bigint = p_document;
  insert into asm_documents (title, body, kind, parent_id, deadline)
    values (left('Amendement (' || (select name from asm_delegations where id = p.delegation_id) || ') : ' || d.title, 160), v_body, 'amendement', d.id, d.deadline)
    returning id into v_id;
  insert into asm_parties (document_id, delegation_id) select v_id, delegation_id from asm_parties where document_id = d.id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.asm_close_document(p_document bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('votes');
  perform asm_apply(p_document);
  update asm_documents set closed = true where id = p_document;
end $$;

-- ---- Messages entre délégations (le Bureau n'y a pas accès depuis le site) ----
create or replace function public.asm_messages_list(p_other bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'fromId', m.from_id, 'body', m.body, 'at', m.at,
      'author', coalesce(u.name, 'Ancien membre'), 'role', u.role) order by m.id), '[]')
    from asm_messages m left join asm_profiles u on u.user_id = m.user_id
    where (m.from_id = p.delegation_id and m.to_id = p_other) or (m.from_id = p_other and m.to_id = p.delegation_id));
end $$;

create or replace function public.asm_send_message(p_other bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  if p_other = p.delegation_id then raise exception 'Choisissez une autre délégation.'; end if;
  if not exists (select 1 from asm_delegations where id = p_other) then raise exception 'Délégation introuvable.'; end if;
  insert into asm_messages (from_id, to_id, user_id, body) values (p.delegation_id, p_other, p.user_id, asm_text(p_body, 'Message', 4000));
end $$;

-- ---- Débats ----
create or replace function public.asm_debates_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform asm_who();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'closed', d.closed,
    'count', (select count(*) from asm_speeches s where s.debate_id = d.id)) order by d.id desc), '[]') from asm_debates d);
end $$;

create or replace function public.asm_debate(p_debate bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d public.asm_debates;
begin
  perform asm_who();
  select * into d from asm_debates where id = p_debate;
  if not found then raise exception 'Débat introuvable.'; end if;
  return jsonb_build_object('debate', to_jsonb(d), 'speeches', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'stance', s.stance, 'body', s.body, 'at', s.at, 'author', coalesce(u.name, 'Ancien membre'), 'role', u.role, 'delegation', g.name) order by s.id), '[]')
    from asm_speeches s left join asm_profiles u on u.user_id = s.user_id left join asm_delegations g on g.id = s.delegation_id where s.debate_id = p_debate));
end $$;

create or replace function public.asm_create_debate(p_title text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform asm_who('debats');
  insert into asm_debates (title, body) values (asm_text(p_title, 'Sujet', 160), asm_text(p_body, 'Présentation', 5000)) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.asm_speak(p_debate bigint, p_stance text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who(); v_closed boolean; v_stance text := p_stance;
begin
  select closed into v_closed from asm_debates where id = p_debate for share;
  if v_closed is null then raise exception 'Débat introuvable.'; end if;
  if v_closed then raise exception 'Ce débat est clos.'; end if;
  if asm_can(p, 'debats') and (p.delegation_id is null or v_stance = 'presidence') then v_stance := 'presidence';
  elsif p.delegation_id is null then raise exception 'Réservé aux membres d’une délégation.';
  elsif v_stance is null or v_stance not in ('pour','contre','neutre') then raise exception 'Position invalide.';
  end if;
  insert into asm_speeches (debate_id, user_id, delegation_id, stance, body)
    values (p_debate, p.user_id, case when v_stance = 'presidence' then null else p.delegation_id end, v_stance, asm_text(p_body, 'Intervention', 4000));
end $$;

create or replace function public.asm_close_debate(p_debate bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('debats');
  update asm_debates set closed = true where id = p_debate;
end $$;

-- ---- Ressources : communes (sans délégation) ou propres à une délégation ----
create or replace function public.asm_resources_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'delegation', g.name, 'title', r.title, 'body', r.body, 'url', r.url,
      'fileName', r.file_name, 'at', r.at, 'author', coalesce(u.name, 'Ancien membre'), 'role', u.role, 'authorDelegationId', u.delegation_id,
      'canDelete', asm_can(p, 'ressources') or r.user_id is not distinct from p.user_id) order by r.id desc), '[]')
    from asm_resources r left join asm_profiles u on u.user_id = r.user_id left join asm_delegations g on g.id = r.delegation_id
    where (asm_can(p, 'ressources') and p.delegation_id is null) or r.delegation_id is null or r.delegation_id = p.delegation_id
      or r.user_id = p.user_id);
end $$;

create or replace function public.asm_add_resource(p_delegation bigint, p_title text, p_body text, p_url text, p_file_name text, p_file_data text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who(); v_del bigint; v_url text := asm_text(p_url, 'Lien', 500, true); v_name text;
begin
  if asm_can(p, 'ressources') then v_del := p_delegation;
  elsif p.delegation_id is null then raise exception 'Réservé aux membres d’une délégation.';
  else v_del := p.delegation_id;
  end if;
  if v_url <> '' and v_url !~* '^https?://' then raise exception 'Le lien doit commencer par http:// ou https://'; end if;
  if p_file_data is not null then
    v_name := asm_text(p_file_name, 'Nom du fichier', 120);
    if p_file_data = '' or length(p_file_data) > 2800000 then raise exception 'Le fichier doit peser au plus 2 Mo.'; end if;
  end if;
  insert into asm_resources (delegation_id, title, body, url, file_name, file_data, user_id)
    values (v_del, asm_text(p_title, 'Titre', 160), asm_text(p_body, 'Description', 5000, true), v_url, v_name, p_file_data, p.user_id);
end $$;

create or replace function public.asm_resource_file(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who(); r public.asm_resources;
begin
  select * into r from asm_resources where id = p_id
    and ((asm_can(p, 'ressources') and p.delegation_id is null) or delegation_id is null or delegation_id = p.delegation_id or user_id = p.user_id);
  if not found or r.file_data is null then raise exception 'Fichier introuvable.'; end if;
  return jsonb_build_object('name', r.file_name, 'data', r.file_data);
end $$;

create or replace function public.asm_delete_resource(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who();
begin
  delete from asm_resources where id = p_id and (asm_can(p, 'ressources') or user_id = p.user_id);
  if not found then raise exception 'Vous ne pouvez retirer que vos propres ressources.'; end if;
end $$;

-- ---- Bureau ----
create or replace function public.asm_admin()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('bureau');
begin
  return jsonb_build_object(
    'bureauCode', (select value from asm_settings where key = 'bureau_code' and p.permissions is null),
    'notifyToken', (select value from asm_settings where key = 'notify_token' and p.permissions is null),
    'bureau', (select coalesce(jsonb_agg(jsonb_build_object('email', u.email, 'name', b.name, 'permissions', b.permissions, 'self', b.user_id = p.user_id) order by b.name), '[]')
      from asm_profiles b join auth.users u on u.id = b.user_id where b.is_bureau and p.permissions is null),
    'delegations', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'country', country) order by name), '[]') from asm_delegations),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('email', x.email, 'delegationId', x.delegation_id, 'role', x.role, 'name', m.name, 'emoji', x.emoji, 'title', x.title, 'color', x.color)
        order by g.name, x.role), '[]')
      from asm_invites x join asm_delegations g on g.id = x.delegation_id
      left join auth.users u on lower(u.email) = x.email left join asm_profiles m on m.user_id = u.id
      where asm_can(p, 'acces')));
end $$;

create or replace function public.asm_create_delegation(p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := asm_text(p_name, 'Nom de la délégation', 60);
begin
  perform asm_who('delegations');
  if exists (select 1 from asm_delegations where name = v_name) then raise exception 'Cette délégation existe déjà.'; end if;
  insert into asm_delegations (name) values (v_name);
end $$;

-- Suppression définitive : la délégation, ses accès et tout ce qu’elle a écrit ou voté.
create or replace function public.asm_delete_delegation(p_delegation bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('delegations');
  if not exists (select 1 from asm_delegations where id = p_delegation) then raise exception 'Délégation introuvable.'; end if;
  delete from asm_votes where delegation_id = p_delegation;
  delete from asm_parties where delegation_id = p_delegation;
  delete from asm_positions where delegation_id = p_delegation;
  delete from asm_messages where p_delegation in (from_id, to_id);
  delete from asm_speeches where delegation_id = p_delegation;
  delete from asm_resources where delegation_id = p_delegation;
  delete from asm_invites where delegation_id = p_delegation;
  update asm_profiles set delegation_id = null, role = 'bureau' where delegation_id = p_delegation and is_bureau;
  delete from asm_profiles where delegation_id = p_delegation;
  delete from asm_delegations where id = p_delegation;
end $$;

drop function if exists public.asm_new_code(bigint);
drop function if exists public.asm_set_member(uuid, bigint, text);

-- Autorise une adresse sur un siège, ou change le siège d’une adresse déjà autorisée.
create or replace function public.asm_seat(p_email text, p_delegation bigint, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text := lower(asm_text(p_email, 'Adresse e-mail', 200)); v_user uuid;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Adresse e-mail invalide.'; end if;
  if p_role is null or p_role not in ('porte-parole','emissaire','juriste') then raise exception 'Rôle invalide.'; end if;
  if not exists (select 1 from asm_delegations where id = p_delegation) then raise exception 'Délégation introuvable.'; end if;
  select p.user_id into v_user from asm_profiles p join auth.users u on u.id = p.user_id where lower(u.email) = v_email;
  if exists (select 1 from asm_invites where delegation_id = p_delegation and role = p_role and email <> v_email) then
    raise exception 'Ce siège est déjà attribué : retirez d’abord son titulaire.';
  end if;
  insert into asm_invites values (v_email, p_delegation, p_role)
    on conflict (email) do update set delegation_id = excluded.delegation_id, role = excluded.role;
  update asm_profiles set delegation_id = p_delegation, role = p_role where user_id = v_user;
end $$;

create or replace function public.asm_allow(p_email text, p_delegation bigint, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('acces');
  perform asm_seat(p_email, p_delegation, p_role);
end $$;

-- Le membre du Bureau prend un siège avec son propre compte, ou le quitte (p_delegation vide).
create or replace function public.asm_take_seat(p_delegation bigint, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text := (select lower(email) from auth.users where id = auth.uid());
begin
  perform asm_who('bureau');
  if p_delegation is null then
    delete from asm_invites where email = v_email;
    update asm_profiles set delegation_id = null, role = 'bureau' where user_id = auth.uid();
  else perform asm_seat(v_email, p_delegation, p_role);
  end if;
end $$;

-- Nommer au Bureau, changer les droits, ou retirer (p_permissions vide). « tout » : tous les droits.
create or replace function public.asm_set_bureau(p_email text, p_permissions jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('president'); t public.asm_profiles; v text[];
begin
  select x.* into t from asm_profiles x join auth.users u on u.id = x.user_id where lower(u.email) = lower(p_email) for update of x;
  if not found then raise exception 'Cette personne n’a pas encore créé son compte.'; end if;
  if t.user_id = p.user_id then raise exception 'Vous ne pouvez pas modifier vos propres droits.'; end if;
  select array_agg(distinct value) into v from jsonb_array_elements_text(coalesce(p_permissions, '[]'));
  if v is not null and not v <@ array['tout','delegations','acces','dossiers','votes','debats','ressources'] then raise exception 'Droit inconnu.'; end if;
  -- Qui avait tous les droits a pu lire le code du Bureau : on le change quand il les perd.
  if t.is_bureau and t.permissions is null and not coalesce('tout' = any (v), false) then
    update asm_settings set value = asm_code() where key = 'bureau_code';
  end if;
  if v is not null then
    update asm_profiles set is_bureau = true, permissions = case when 'tout' = any (v) then null else v end where user_id = t.user_id;
  elsif t.delegation_id is not null then
    update asm_profiles set is_bureau = false, permissions = null where user_id = t.user_id;
  else
    delete from asm_profiles where user_id = t.user_id;
  end if;
end $$;

-- Champs vides : on revient au drapeau, à l’intitulé et à la couleur du pays.
create or replace function public.asm_set_style(p_email text, p_emoji text, p_title text, p_color text)
returns void language plpgsql security definer set search_path = public as $$
declare v_emoji text := asm_text(p_emoji, 'Emoji', 16, true); v_title text := asm_text(p_title, 'Intitulé', 40, true); v_color text := btrim(coalesce(p_color, ''));
begin
  perform asm_who('acces');
  if v_color <> '' and v_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Couleur invalide.'; end if;
  update asm_invites set emoji = nullif(v_emoji, ''), title = nullif(v_title, ''), color = nullif(v_color, '') where email = lower(p_email);
  if not found then raise exception 'Adresse introuvable.'; end if;
end $$;

-- L’accès est coupé aussitôt ; les textes déjà publiés restent, sans nom.
create or replace function public.asm_revoke(p_email text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('acces');
  delete from asm_invites where email = lower(p_email);
  -- Un membre du Bureau quitte seulement son siège, son compte reste.
  update asm_profiles p set delegation_id = null, role = 'bureau' from auth.users u where u.id = p.user_id and lower(u.email) = lower(p_email) and p.is_bureau;
  delete from asm_profiles p using auth.users u where u.id = p.user_id and lower(u.email) = lower(p_email) and not p.is_bureau;
end $$;

-- ---- Actualité et prises de position ----
-- Page publique : les dossiers et les seules positions adoptées, sans nom de membre.
create or replace function public.asm_public_news()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'summary', n.summary, 'url', n.url, 'source', n.source,
    'closed', n.closed, 'at', n.at,
    'positions', (select coalesce(jsonb_agg(jsonb_build_object('delegation', g.name, 'stance', x.stance, 'body', x.body, 'at', x.adopted_at) order by x.adopted_at), '[]')
      from asm_positions x join asm_delegations g on g.id = x.delegation_id where x.news_id = n.id and x.adopted_at is not null)
    ) order by n.id desc), '[]') from asm_news n
$$;

-- ---- Carte ----
-- Lisible sans compte : les pays représentés et ceux des dossiers. Les signatures restent réservées aux membres.
create or replace function public.asm_public_map()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'delegations', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'country', country) order by name), '[]') from asm_delegations),
    'dossiers', (select coalesce(jsonb_object_agg(id, country), '{}') from asm_news where country is not null))
$$;

create or replace function public.asm_set_country(p_delegation bigint, p_country text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(upper(btrim(coalesce(p_country, ''))), '');
begin
  perform asm_who('delegations');
  if v !~ '^[A-Z0-9]{3}$' then raise exception 'Pays inconnu.'; end if;
  if exists (select 1 from asm_delegations where country = v and id <> p_delegation) then raise exception 'Ce pays est déjà représenté par une autre délégation.'; end if;
  update asm_delegations set country = v where id = p_delegation;
  if not found then raise exception 'Délégation introuvable.'; end if;
end $$;

create or replace function public.asm_set_news_country(p_news bigint, p_country text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(upper(btrim(coalesce(p_country, ''))), '');
begin
  perform asm_who('dossiers');
  if v !~ '^[A-Z0-9]{3}$' then raise exception 'Pays inconnu.'; end if;
  update asm_news set country = v where id = p_news;
  if not found then raise exception 'Dossier introuvable.'; end if;
end $$;

create or replace function public.asm_drafts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'newsId', x.news_id, 'stance', x.stance, 'body', x.body, 'version', x.version,
      'mine', x.user_id is not distinct from p.user_id, 'author', coalesce(u.name, 'Ancien membre'), 'role', u.role)), '[]')
    from asm_positions x left join asm_profiles u on u.user_id = x.user_id
    where x.delegation_id = p.delegation_id and x.adopted_at is null);
end $$;

create or replace function public.asm_create_news(p_title text, p_summary text, p_url text, p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text := asm_text(p_url, 'Lien', 500, true);
begin
  perform asm_who('dossiers');
  if v_url <> '' and v_url !~* '^https?://' then raise exception 'Le lien doit commencer par http:// ou https://'; end if;
  insert into asm_news (title, summary, url, source) values (asm_text(p_title, 'Titre', 200), asm_text(p_summary, 'Résumé', 2000),
    v_url, asm_text(p_source, 'Source', 80, true));
end $$;

create or replace function public.asm_close_news(p_news bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('dossiers');
  update asm_news set closed = true where id = p_news;
end $$;

create or replace function public.asm_propose(p_news bigint, p_stance text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation'); v_closed boolean; v_body text := asm_text(p_body, 'Déclaration', 1500);
begin
  select closed into v_closed from asm_news where id = p_news for share;
  if v_closed is null then raise exception 'Dossier introuvable.'; end if;
  if v_closed then raise exception 'Ce dossier est clos.'; end if;
  if p_stance is null or p_stance not in ('salue','deplore','condamne','inquiete','prend-acte') then raise exception 'Position invalide.'; end if;
  insert into asm_positions as x (news_id, delegation_id, stance, body, user_id) values (p_news, p.delegation_id, p_stance, v_body, p.user_id)
    on conflict (news_id, delegation_id) do update set stance = excluded.stance, body = excluded.body, user_id = excluded.user_id, version = x.version + 1
    where x.adopted_at is null;
  if not found then raise exception 'La position de votre délégation est déjà adoptée.'; end if;
end $$;

-- Un deuxième membre approuve le texte qu'il a lu (p_version) : il devient public.
create or replace function public.asm_approve(p_position bigint, p_version int)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation'); x public.asm_positions;
begin
  select * into x from asm_positions where id = p_position and delegation_id = p.delegation_id for update;
  if not found then raise exception 'Proposition introuvable.'; end if;
  if x.adopted_at is not null then raise exception 'La position de votre délégation est déjà adoptée.'; end if;
  if (select closed from asm_news where id = x.news_id) then raise exception 'Ce dossier est clos.'; end if;
  if x.user_id is null then raise exception 'Son auteur a quitté la délégation : proposez à nouveau le texte.'; end if;
  if x.user_id = p.user_id then raise exception 'Un autre membre de la délégation doit approuver votre texte.'; end if;
  if x.version <> p_version then raise exception 'Le texte a changé : relisez-le avant d’approuver.'; end if;
  update asm_positions set adopted_at = now() where id = p_position;
end $$;

-- ---- Événements de crise (le Bureau, maître du jeu) ----
create or replace function public.asm_public_events()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'country', country, 'deadline', deadline, 'at', at,
    'closed', closed or coalesce(deadline < now(), false)) order by id desc), '[]') from asm_events
$$;

create or replace function public.asm_create_event(p_title text, p_body text, p_country text, p_deadline timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(upper(btrim(coalesce(p_country, ''))), '');
begin
  perform asm_who('dossiers');
  if v !~ '^[A-Z0-9]{3}$' then raise exception 'Pays inconnu.'; end if;
  if p_deadline <= now() then raise exception 'La date limite doit être à venir.'; end if;
  insert into asm_events (title, body, country, deadline) values (asm_text(p_title, 'Titre', 160), asm_text(p_body, 'Texte', 2000), v, p_deadline);
end $$;

create or replace function public.asm_close_event(p_event bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who('dossiers');
  update asm_events set closed = true where id = p_event;
end $$;

-- ---- Alliances : chaque délégation choisit d'afficher ou de cacher son appartenance ----
create or replace function public.asm_alliances_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'color', a.color,
      'status', (select status from asm_alliance_members where alliance_id = a.id and delegation_id = p.delegation_id),
      'shown', (select shown from asm_alliance_members where alliance_id = a.id and delegation_id = p.delegation_id),
      'members', (select jsonb_agg(jsonb_build_object('delegationId', g.id, 'name', g.name, 'status', m.status, 'shown', m.shown) order by g.name)
        from asm_alliance_members m join asm_delegations g on g.id = m.delegation_id where m.alliance_id = a.id)
    ) order by a.id desc), '[]')
    from asm_alliances a where exists (select 1 from asm_alliance_members where alliance_id = a.id and delegation_id = p.delegation_id));
end $$;

-- Lisible par tous : les seules délégations qui ont choisi de s'afficher.
create or replace function public.asm_public_alliances()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.id), '[]') from (
    select a.id, jsonb_build_object('id', a.id, 'name', a.name, 'color', a.color,
      'members', jsonb_agg(jsonb_build_object('delegationId', g.id, 'name', g.name) order by g.name)) j
    from asm_alliances a join asm_alliance_members m on m.alliance_id = a.id and m.status = 'membre' and m.shown
    join asm_delegations g on g.id = m.delegation_id group by a.id) x
$$;

drop function if exists public.asm_create_alliance(text, text);
create or replace function public.asm_create_alliance(p_name text, p_color text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation'); v_id bigint; v_name text := asm_text(p_name, 'Nom', 60);
begin
  if p_color is null or p_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Couleur invalide.'; end if;
  if not asm_agreed(p, 'alliance-create', jsonb_build_object('name', v_name, 'color', p_color)) then return jsonb_build_object('pending', true); end if;
  insert into asm_alliances (name, color) values (v_name, p_color) returning id into v_id;
  insert into asm_alliance_members values (v_id, p.delegation_id, 'membre', false);
  return jsonb_build_object('pending', false);
end $$;

drop function if exists public.asm_invite_alliance(bigint, bigint);
create or replace function public.asm_invite_alliance(p_alliance bigint, p_delegation bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  if not exists (select 1 from asm_alliance_members where alliance_id = p_alliance and delegation_id = p.delegation_id and status = 'membre') then
    raise exception 'Alliance introuvable.';
  end if;
  if not exists (select 1 from asm_delegations where id = p_delegation) then raise exception 'Délégation introuvable.'; end if;
  if not asm_agreed(p, 'alliance-invite', jsonb_build_object('alliance', p_alliance, 'delegation', p_delegation)) then return jsonb_build_object('pending', true); end if;
  insert into asm_alliance_members values (p_alliance, p_delegation, 'invitee', false) on conflict do nothing;
  return jsonb_build_object('pending', false);
end $$;

drop function if exists public.asm_answer_alliance(bigint, boolean);
create or replace function public.asm_answer_alliance(p_alliance bigint, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  if not exists (select 1 from asm_alliance_members where alliance_id = p_alliance and delegation_id = p.delegation_id and status = 'invitee') then
    raise exception 'Invitation introuvable.';
  end if;
  if not asm_agreed(p, 'alliance-answer', jsonb_build_object('alliance', p_alliance, 'accept', coalesce(p_accept, false))) then return jsonb_build_object('pending', true); end if;
  delete from asm_motions where delegation_id = p.delegation_id and action = 'alliance-answer' and (payload->>'alliance')::bigint = p_alliance;
  if p_accept then
    update asm_alliance_members set status = 'membre' where alliance_id = p_alliance and delegation_id = p.delegation_id and status = 'invitee';
  else
    delete from asm_alliance_members where alliance_id = p_alliance and delegation_id = p.delegation_id and status = 'invitee';
  end if;
  return jsonb_build_object('pending', false);
end $$;

drop function if exists public.asm_show_alliance(bigint, boolean);
create or replace function public.asm_show_alliance(p_alliance bigint, p_shown boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  if not exists (select 1 from asm_alliance_members where alliance_id = p_alliance and delegation_id = p.delegation_id and status = 'membre') then
    raise exception 'Alliance introuvable.';
  end if;
  if not asm_agreed(p, 'alliance-show', jsonb_build_object('alliance', p_alliance, 'shown', coalesce(p_shown, false))) then return jsonb_build_object('pending', true); end if;
  delete from asm_motions where delegation_id = p.delegation_id and action = 'alliance-show' and (payload->>'alliance')::bigint = p_alliance;
  update asm_alliance_members set shown = coalesce(p_shown, false) where alliance_id = p_alliance and delegation_id = p.delegation_id and status = 'membre';
  return jsonb_build_object('pending', false);
end $$;

drop function if exists public.asm_leave_alliance(bigint);
create or replace function public.asm_leave_alliance(p_alliance bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  if not exists (select 1 from asm_alliance_members where alliance_id = p_alliance and delegation_id = p.delegation_id) then raise exception 'Alliance introuvable.'; end if;
  if not asm_agreed(p, 'alliance-leave', jsonb_build_object('alliance', p_alliance)) then return jsonb_build_object('pending', true); end if;
  delete from asm_motions where delegation_id = p.delegation_id and (payload->>'alliance')::bigint = p_alliance;
  delete from asm_alliance_members where alliance_id = p_alliance and delegation_id = p.delegation_id;
  delete from asm_alliances a where a.id = p_alliance
    and not exists (select 1 from asm_alliance_members where alliance_id = a.id and status = 'membre');
  return jsonb_build_object('pending', false);
end $$;

-- ---- Journal public de la semaine : positions, résultats (en nombres seulement), crises ----
create or replace function public.asm_public_journal()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'positions', (select coalesce(jsonb_agg(jsonb_build_object('delegation', g.name, 'stance', x.stance, 'body', x.body, 'news', n.title, 'at', x.adopted_at) order by x.adopted_at desc), '[]')
      from asm_positions x join asm_delegations g on g.id = x.delegation_id join asm_news n on n.id = x.news_id where x.adopted_at > now() - interval '7 days'),
    'results', (select coalesce(jsonb_agg(r.j order by r.at desc), '[]') from (
      select max(y.at) at, jsonb_build_object('title', d.title, 'kind', d.kind,
        'yes', count(*) filter (where y.decision = 'signe'), 'no', count(*) filter (where y.decision = 'refuse'),
        'abstention', count(*) filter (where y.decision = 'abstention'), 'pending', count(*) filter (where y.decision is null)) j
      from asm_documents d join asm_parties y on y.document_id = d.id group by d.id having max(y.at) > now() - interval '7 days') r),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'body', body, 'at', at) order by at desc), '[]')
      from asm_events where at > now() - interval '7 days'))
$$;

-- ---- Alertes par e-mail : une file d'attente, vidée par une tâche GitHub ----
create or replace function public.asm_notify(p_delegation bigint, p_subject text, p_path text)
returns void language sql security definer set search_path = public as $$
  insert into asm_outbox (user_id, subject, path)
  select user_id, p_subject, p_path from asm_profiles p
  where p.notify and (p_delegation is null or p.delegation_id = p_delegation) and p.user_id is distinct from auth.uid()
    and not exists (select 1 from asm_outbox o where o.user_id = p.user_id and o.subject = p_subject and o.sent_at is null)
$$;

create or replace function public.asm_trg_party() returns trigger language plpgsql security definer set search_path = public as $$
declare v_kind text;
begin
  select kind into v_kind from asm_documents where id = new.document_id;
  perform asm_notify(new.delegation_id, case v_kind when 'vote' then 'Un vote est ouvert' when 'amendement' then 'Un amendement est soumis au vote' else 'Un document attend votre signature' end,
    case v_kind when 'vote' then '#/votes' else '#/documents' end);
  return new;
end $$;
create or replace function public.asm_trg_message() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform asm_notify(new.to_id, 'Votre délégation a reçu un message', '#/messages/' || new.from_id);
  return new;
end $$;
create or replace function public.asm_trg_alliance() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'invitee' then perform asm_notify(new.delegation_id, 'Votre délégation est invitée dans une alliance', '#/alliances'); end if;
  return new;
end $$;
create or replace function public.asm_trg_event() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform asm_notify(null, 'Événement de crise : ' || new.title, '#/actualite');
  return new;
end $$;
drop trigger if exists asm_party_alert on public.asm_parties;
create trigger asm_party_alert after insert on public.asm_parties for each row execute function public.asm_trg_party();
drop trigger if exists asm_message_alert on public.asm_messages;
create trigger asm_message_alert after insert on public.asm_messages for each row execute function public.asm_trg_message();
drop trigger if exists asm_alliance_alert on public.asm_alliance_members;
create trigger asm_alliance_alert after insert on public.asm_alliance_members for each row execute function public.asm_trg_alliance();
drop trigger if exists asm_event_alert on public.asm_events;
create trigger asm_event_alert after insert on public.asm_events for each row execute function public.asm_trg_event();

-- Chaque fait marquant écrit une ligne. Les alliances cachées et les destinataires des messages n'y figurent pas.
create or replace function public.asm_trg_log() returns trigger language plpgsql security definer set search_path = public as $$
declare
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  t text := substr(tg_table_name, 5);
  a text; d text; who uuid := auth.uid();
  g bigint := coalesce((r->>'delegation_id')::bigint, (r->>'from_id')::bigint);
begin
  if t = 'documents' then
    if tg_op = 'INSERT' then a := 'Texte ouvert'; elsif (n->>'closed')::boolean and not (o->>'closed')::boolean then a := 'Texte clos'; end if;
    d := r->>'title';
  elsif t = 'parties' then
    if n->>'decision' is not null and o->>'decision' is null then
      a := case n->>'decision' when 'signe' then 'Décision : pour' when 'refuse' then 'Décision : contre' else 'Décision : abstention' end;
      select title into d from asm_documents where id = (r->>'document_id')::bigint;
    end if;
  elsif t = 'positions' then
    if n->>'adopted_at' is not null and o->>'adopted_at' is null then
      a := 'Position adoptée'; select title into d from asm_news where id = (r->>'news_id')::bigint;
    end if;
  elsif t = 'messages' then a := 'Message envoyé';
  elsif t = 'news' then a := 'Dossier ouvert'; d := r->>'title';
  elsif t = 'events' then a := 'Événement de crise'; d := r->>'title';
  elsif t = 'debates' then a := 'Séance de débat ouverte'; d := r->>'title';
  elsif t = 'speeches' then a := 'Intervention en débat'; select title into d from asm_debates where id = (r->>'debate_id')::bigint;
  elsif t = 'resources' then
    a := case when tg_op = 'DELETE' then 'Ressource retirée' else 'Ressource ajoutée' end;
    if g is null then d := r->>'title'; end if;
  elsif t = 'invites' then a := case when tg_op = 'DELETE' then 'Accès retiré' else 'Accès autorisé' end; d := r->>'email';
  elsif t = 'profiles' then
    d := r->>'name';
    if tg_op = 'INSERT' then a := 'Compte inscrit';
    elsif tg_op = 'DELETE' then a := 'Compte supprimé'; d := null;
    elsif (n->'is_bureau', n->'permissions') is distinct from (o->'is_bureau', o->'permissions') then a := 'Droits du Bureau modifiés';
    end if;
  elsif t = 'delegations' then a := case when tg_op = 'DELETE' then 'Délégation supprimée' else 'Délégation créée' end; d := r->>'name'; g := null;
  elsif t = 'alliance_members' then
    if (n->>'shown')::boolean is distinct from (o->>'shown')::boolean then
      a := case when (n->>'shown')::boolean then 'Alliance affichée' else 'Alliance masquée' end;
      select name into d from asm_alliances where id = (r->>'alliance_id')::bigint;
    end if;
  end if;
  if a is not null then
    insert into asm_logs (user_id, delegation, action, detail) values (who, (select name from asm_delegations where id = g), a, d);
    delete from asm_logs where at < now() - interval '1 year';
  end if;
  return null;
end $$;
drop trigger if exists asm_log_documents on public.asm_documents;
create trigger asm_log_documents after insert or update on public.asm_documents for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_parties on public.asm_parties;
create trigger asm_log_parties after update on public.asm_parties for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_positions on public.asm_positions;
create trigger asm_log_positions after insert or update on public.asm_positions for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_messages on public.asm_messages;
create trigger asm_log_messages after insert on public.asm_messages for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_news on public.asm_news;
create trigger asm_log_news after insert on public.asm_news for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_events on public.asm_events;
create trigger asm_log_events after insert on public.asm_events for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_debates on public.asm_debates;
create trigger asm_log_debates after insert on public.asm_debates for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_speeches on public.asm_speeches;
create trigger asm_log_speeches after insert on public.asm_speeches for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_resources on public.asm_resources;
create trigger asm_log_resources after insert or delete on public.asm_resources for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_invites on public.asm_invites;
create trigger asm_log_invites after insert or delete on public.asm_invites for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_profiles on public.asm_profiles;
create trigger asm_log_profiles after insert or update or delete on public.asm_profiles for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_delegations on public.asm_delegations;
create trigger asm_log_delegations after insert or delete on public.asm_delegations for each row execute function public.asm_trg_log();
drop trigger if exists asm_log_alliance_members on public.asm_alliance_members;
create trigger asm_log_alliance_members after update on public.asm_alliance_members for each row execute function public.asm_trg_log();

create or replace function public.asm_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform asm_who('president');
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'delegations', (select count(*) from asm_delegations), 'members', (select count(*) from asm_profiles),
      'texts', (select count(*) from asm_documents), 'positions', (select count(*) from asm_positions where adopted_at is not null),
      'messages', (select count(*) from asm_messages), 'speeches', (select count(*) from asm_speeches),
      'resources', (select count(*) from asm_resources)),
    'delegations', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
        'members', (select count(*) from asm_profiles x where x.delegation_id = g.id),
        'decisions', (select count(*) from asm_parties x where x.delegation_id = g.id and x.decision is not null),
        'positions', (select count(*) from asm_positions x where x.delegation_id = g.id and x.adopted_at is not null),
        'messages', (select count(*) from asm_messages x where x.from_id = g.id),
        'speeches', (select count(*) from asm_speeches x where x.delegation_id = g.id)) order by g.name), '[]') from asm_delegations g),
    'days', (select jsonb_agg(jsonb_build_object('day', s.day::date,
        'count', (select count(*) from asm_logs l where l.at >= s.day and l.at < s.day + interval '1 day')) order by s.day)
      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') s(day)),
    'logs', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'name', p.name, 'delegation', l.delegation, 'action', l.action, 'detail', l.detail) order by l.id desc), '[]')
      from (select * from asm_logs order by id desc limit 300) l left join asm_profiles p on p.user_id = l.user_id));
end $$;

create or replace function public.asm_set_notify(p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform asm_who();
  update asm_profiles set notify = coalesce(p_on, false) where user_id = auth.uid();
end $$;

-- Réservé à la tâche d'envoi, qui présente le jeton secret. Chaque alerte n'est remise qu'une fois.
create or replace function public.asm_outbox_take(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if p_token is distinct from (select value from asm_settings where key = 'notify_token') then raise exception 'Jeton refusé.'; end if;
  delete from asm_outbox where at < now() - interval '30 days';
  with taken as (
    update asm_outbox set sent_at = now() where id in (select id from asm_outbox where sent_at is null order by id limit 50)
    returning id, user_id, subject, path)
  select coalesce(jsonb_agg(jsonb_build_object('email', u.email, 'subject', t.subject, 'path', t.path) order by t.id), '[]') into v
    from taken t join auth.users u on u.id = t.user_id where u.email_confirmed_at is not null;
  return v;
end $$;

-- ---- Tableau de bord : tout ce qui attend le membre et sa délégation ----
create or replace function public.asm_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  return jsonb_build_object(
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'title', d.title, 'deadline', d.deadline,
        'voted', exists (select 1 from asm_votes v where v.document_id = d.id and v.user_id = p.user_id and v.delegation_id = p.delegation_id)) order by d.deadline nulls last, d.id), '[]')
      from asm_documents d join asm_parties y on y.document_id = d.id and y.delegation_id = p.delegation_id
      where y.decision is null and not d.closed and not coalesce(d.deadline < now(), false)
        and not (d.kind = 'signature' and exists (select 1 from asm_documents c where c.parent_id = d.id and not c.closed))),
    'motions', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'action', m.action, 'document', m.payload->'document') order by m.id), '[]')
      from asm_motions m join asm_profiles u on u.user_id = m.user_id and u.delegation_id = m.delegation_id
      where m.delegation_id = p.delegation_id and m.user_id <> p.user_id),
    'positions', (select coalesce(jsonb_agg(jsonb_build_object('newsId', n.id, 'title', n.title) order by n.id), '[]')
      from asm_positions x join asm_news n on n.id = x.news_id
      where x.delegation_id = p.delegation_id and x.adopted_at is null and not n.closed and x.user_id is distinct from p.user_id and x.user_id is not null),
    'dossiers', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title) order by n.id), '[]') from asm_news n
      where not n.closed and not exists (select 1 from asm_positions x where x.news_id = n.id and x.delegation_id = p.delegation_id)),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.id), '[]')
      from asm_alliance_members m join asm_alliances a on a.id = m.alliance_id where m.delegation_id = p.delegation_id and m.status = 'invitee'),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('fromId', g.id, 'name', g.name, 'count', c.n) order by g.name), '[]')
      from (select msg.from_id, count(*) n from asm_messages msg
            left join asm_reads r on r.user_id = p.user_id and r.other_id = msg.from_id
            where msg.to_id = p.delegation_id and msg.id > coalesce(r.last_id, 0) group by msg.from_id) c
      join asm_delegations g on g.id = c.from_id));
end $$;

create or replace function public.asm_mark_read(p_other bigint)
returns void language plpgsql security definer set search_path = public as $$
declare p public.asm_profiles := asm_who('delegation');
begin
  insert into asm_reads (user_id, other_id, last_id)
    select p.user_id, p_other, max(id) from asm_messages where from_id = p_other and to_id = p.delegation_id having max(id) is not null
    on conflict (user_id, other_id) do update set last_id = excluded.last_id;
end $$;

-- ---- Droits : seuls les comptes connectés appellent les fonctions, jamais les outils internes ----
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'asm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('asm_code', 'asm_text', 'asm_who', 'asm_can', 'asm_seat', 'asm_apply', 'asm_notify', 'asm_agreed') and f.proname not like 'asm\_trg\_%' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname in ('asm_public_news', 'asm_public_map', 'asm_public_events', 'asm_public_alliances', 'asm_public_journal', 'asm_outbox_take') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;

-- Le code à utiliser pour créer le compte du Bureau :
select value as code_du_bureau from public.asm_settings where key = 'bureau_code';
