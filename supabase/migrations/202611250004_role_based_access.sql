-- Three PRD personas: admin/librarian, circulation staff, and member/visitor.
-- Existing staff assignments are preserved; newly provisioned accounts are
-- members until an administrator explicitly grants management access.
alter table public.profiles alter column role set default 'member';
alter table public.profiles alter column full_name set default 'Anggota';

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Anggota'
  );
begin
  if char_length(profile_name) < 2 then profile_name := 'Anggota'; end if;
  -- Never accept a role or activation flag from user-editable Auth metadata.
  insert into public.profiles (id, full_name, role, is_active)
  values (new.id, left(profile_name, 100), 'member', true);
  return new;
end;
$$;

create or replace function private.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role in ('admin', 'staff')
      and is_active = true
  );
$$;

-- Staff can read inventory for availability checks, but cannot modify it,
-- print labels, or manage reference data and library policies.
drop policy books_update_staff on public.books;
create policy books_update_admin on public.books for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

drop policy copies_update_staff on public.book_copies;
create policy copies_update_admin on public.book_copies for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

-- Keep the proven atomic inventory implementations, but move them out of the
-- exposed public schema. Only checked, admin-only wrappers remain in PostgREST.
alter function public.create_book_with_copies(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) set schema private;
alter function private.create_book_with_copies(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) rename to create_book_with_copies_impl;
revoke all on function private.create_book_with_copies_impl(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) from public, anon, authenticated;

create function public.create_book_with_copies(
  p_existing_book_id uuid,
  p_isbn_13 text,
  p_title text,
  p_author text,
  p_publisher text,
  p_publish_year smallint,
  p_cover_url text,
  p_category_id uuid,
  p_rack_location_id uuid,
  p_condition public.book_condition,
  p_quantity integer,
  p_is_manual_entry boolean,
  p_metadata_source public.metadata_source
)
returns table (book_id uuid, copy_id uuid, copy_code text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Inventaris hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  return query select * from private.create_book_with_copies_impl(
    p_existing_book_id, p_isbn_13, p_title, p_author, p_publisher,
    p_publish_year, p_cover_url, p_category_id, p_rack_location_id,
    p_condition, p_quantity, p_is_manual_entry, p_metadata_source
  );
end;
$$;

alter function public.update_book_copy(uuid, uuid, public.book_condition, public.copy_status) set schema private;
alter function private.update_book_copy(uuid, uuid, public.book_condition, public.copy_status) rename to update_book_copy_impl;
revoke all on function private.update_book_copy_impl(uuid, uuid, public.book_condition, public.copy_status) from public, anon, authenticated;

create function public.update_book_copy(
  p_copy_id uuid,
  p_rack_location_id uuid,
  p_condition public.book_condition,
  p_status public.copy_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Inventaris hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  perform private.update_book_copy_impl(p_copy_id, p_rack_location_id, p_condition, p_status);
end;
$$;

alter function public.mark_labels_printed(uuid[]) set schema private;
alter function private.mark_labels_printed(uuid[]) rename to mark_labels_printed_impl;
revoke all on function private.mark_labels_printed_impl(uuid[]) from public, anon, authenticated;

create function public.mark_labels_printed(p_copy_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Label hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  return private.mark_labels_printed_impl(p_copy_ids);
end;
$$;

-- No direct profile writes, even for the owner of a profile. Role changes use
-- a serialized admin-only RPC, with fresh database checks and lockout guards.
revoke insert, update, delete on public.profiles from anon, authenticated;
create function public.update_user_access(
  p_user_id uuid,
  p_role public.staff_role,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.profiles%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Akses akun hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  if p_user_id is null or p_role is null or p_is_active is null then
    raise exception 'Peran dan status akun tidak valid.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('scanlib:user-access', 0));
  -- Another admin may have revoked the caller while this request waited.
  if not private.is_admin() then
    raise exception 'Akses akun hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  select * into target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Akun tidak ditemukan.' using errcode = 'P0002';
  end if;
  if target.id = auth.uid() and (p_role <> 'admin' or not p_is_active) then
    raise exception 'Admin tidak dapat menurunkan peran atau menonaktifkan akun sendiri.' using errcode = '22023';
  end if;
  if target.role = 'admin' and target.is_active and (p_role <> 'admin' or not p_is_active)
    and not exists (
      select 1 from public.profiles where id <> target.id and role = 'admin' and is_active
    ) then
    raise exception 'Minimal satu admin aktif harus tetap tersedia.' using errcode = '22023';
  end if;

  update public.profiles set role = p_role, is_active = p_is_active where id = p_user_id;
end;
$$;

revoke all on function public.create_book_with_copies(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) from public, anon;
revoke all on function public.update_book_copy(uuid, uuid, public.book_condition, public.copy_status) from public, anon;
revoke all on function public.mark_labels_printed(uuid[]) from public, anon;
revoke all on function public.update_user_access(uuid, public.staff_role, boolean) from public, anon;
grant execute on function public.create_book_with_copies(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) to authenticated;
grant execute on function public.update_book_copy(uuid, uuid, public.book_condition, public.copy_status) to authenticated;
grant execute on function public.mark_labels_printed(uuid[]) to authenticated;
grant execute on function public.update_user_access(uuid, public.staff_role, boolean) to authenticated;

-- Circulation RPCs and loans RLS already call is_active_staff(): both admin
-- and staff retain access, while member/disabled/missing profiles are denied.
-- Public OPAC RPCs remain available to anon and authenticated, and still
-- expose no borrower data, staff data, or private settings.
