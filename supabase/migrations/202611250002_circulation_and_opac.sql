-- Phase 2: circulation and a deliberately narrow public catalog API.
-- Phase 1 allowed manual borrowed statuses without a loan transaction. Refuse to
-- invent borrower history or strand those copies in the new protected workflow.
do $$
begin
  if exists (select 1 from public.book_copies where status = 'dipinjam') then
    raise exception 'Rekonsiliasi eksemplar berstatus dipinjam dari Fase 1 sebelum migrasi sirkulasi. Catat peminjam, ubah status melalui inventaris lama, lalu buat transaksi sirkulasi setelah migrasi.';
  end if;
end;
$$;

create type public.loan_status as enum ('aktif', 'selesai', 'terlambat');

create or replace function private.normalize_borrower_contact(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when trim(value) ~ '^[+0-9().[:space:]-]+$'
      then regexp_replace(value, '[^0-9]', '', 'g')
    else lower(regexp_replace(trim(value), '[[:space:]]', '', 'g'))
  end;
$$;

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  copy_id uuid not null references public.book_copies(id),
  borrower_name text not null,
  borrower_contact text not null,
  borrower_key text generated always as (private.normalize_borrower_contact(borrower_contact)) stored,
  borrowed_at timestamptz not null default now(),
  due_date timestamptz not null,
  returned_at timestamptz,
  status public.loan_status not null default 'aktif',
  borrowed_by uuid references public.profiles(id),
  returned_by uuid references public.profiles(id),
  constraint loans_name_length check (char_length(trim(borrower_name)) between 2 and 100),
  constraint loans_contact_length check (char_length(trim(borrower_contact)) between 3 and 120 and char_length(borrower_key) >= 3),
  constraint loans_due_after_borrow check (due_date > borrowed_at),
  constraint loans_return_after_borrow check (returned_at is null or returned_at >= borrowed_at),
  constraint loans_return_status check (
    (returned_at is null and status in ('aktif', 'terlambat'))
    or (returned_at is not null and status = 'selesai')
  )
);

create unique index loans_one_open_per_copy_idx on public.loans(copy_id) where returned_at is null;
create index loans_open_borrower_idx on public.loans(borrower_key) where returned_at is null;
create index loans_open_due_date_idx on public.loans(due_date) where returned_at is null;
create index loans_borrowed_at_idx on public.loans(borrowed_at desc, id);

alter table public.loans enable row level security;
create policy loans_read_staff on public.loans for select to authenticated
using ((select private.is_active_staff()));
revoke all on public.loans from anon, authenticated;
grant select on public.loans to authenticated;

-- No background job is needed: a loan becomes overdue as soon as its deadline passes.
create view public.loan_records with (security_invoker = true) as
select
  loan.id, loan.copy_id, copy.book_id, copy.copy_code, book.title,
  loan.borrower_name, loan.borrower_contact,
  loan.borrowed_at, loan.due_date, loan.returned_at,
  case
    when loan.returned_at is not null then 'selesai'::public.loan_status
    when loan.due_date < now() then 'terlambat'::public.loan_status
    else 'aktif'::public.loan_status
  end as status
from public.loans as loan
join public.book_copies as copy on copy.id = loan.copy_id
join public.books as book on book.id = copy.book_id;
revoke all on public.loan_records from anon, authenticated;
grant select on public.loan_records to authenticated;

-- Inventory edits cannot bypass circulation, including direct PostgREST updates.
revoke update (status) on public.book_copies from authenticated;
create or replace function private.guard_copy_loan_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if exists (select 1 from public.loans where copy_id = new.id and returned_at is null) then
      if new.status <> 'dipinjam' then
        raise exception 'Eksemplar masih dipinjam. Gunakan pengembalian di halaman sirkulasi.' using errcode = '22023';
      end if;
    elsif new.status = 'dipinjam' then
      raise exception 'Gunakan peminjaman di halaman sirkulasi.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger book_copies_guard_loan_status
before update of status on public.book_copies
for each row execute function private.guard_copy_loan_status();

create or replace function public.borrow_copy(
  p_copy_code text,
  p_borrower_name text,
  p_borrower_contact text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_copy public.book_copies%rowtype;
  settings public.library_settings%rowtype;
  contact_key text := private.normalize_borrower_contact(p_borrower_contact);
  loan_id uuid;
begin
  if not private.is_active_staff() then
    raise exception 'Akun petugas tidak aktif.' using errcode = '42501';
  end if;
  if p_copy_code is null or upper(trim(p_copy_code)) !~ '^[A-Z0-9]{2,8}-[0-9]{2}-[0-9]{4}$'
    or p_borrower_name is null or char_length(trim(p_borrower_name)) not between 2 and 100
    or p_borrower_contact is null or char_length(trim(p_borrower_contact)) not between 3 and 120
    or char_length(contact_key) < 3 then
    raise exception 'Kode eksemplar, nama, atau kontak peminjam tidak valid.' using errcode = '22023';
  end if;

  -- Serialize the same borrower across different copies, then lock the physical copy.
  -- A contact is the borrower identity; always reuse the same phone/email for that person.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(contact_key, 0));
  select * into selected_copy from public.book_copies
  where copy_code = upper(trim(p_copy_code)) for update;
  if not found then
    raise exception 'Kode eksemplar belum terdaftar.' using errcode = 'P0002';
  end if;
  if selected_copy.status <> 'tersedia'
    or exists (select 1 from public.loans where copy_id = selected_copy.id and returned_at is null) then
    raise exception 'Eksemplar tidak tersedia untuk dipinjam.' using errcode = '22023';
  end if;
  if selected_copy.condition = 'rusak_berat' then
    raise exception 'Eksemplar rusak berat tidak dapat dipinjam.' using errcode = '22023';
  end if;

  select * into strict settings from public.library_settings where id = 1 for share;
  if (select count(*) from public.loans where borrower_key = contact_key and returned_at is null) >= settings.max_books_per_borrower then
    raise exception 'Batas buku aktif untuk peminjam ini sudah tercapai.' using errcode = '22023';
  end if;

  insert into public.loans (copy_id, borrower_name, borrower_contact, due_date, borrowed_by)
  values (
    selected_copy.id, trim(p_borrower_name), trim(p_borrower_contact),
    ((now() at time zone settings.timezone) + pg_catalog.make_interval(days => settings.default_loan_days)) at time zone settings.timezone,
    auth.uid()
  ) returning id into loan_id;
  update public.book_copies set status = 'dipinjam' where id = selected_copy.id;
  return loan_id;
end;
$$;

-- The expected loan ID prevents a stale scan from returning a later borrower's loan.
-- Repeating a successful return is safe and never alters a subsequently borrowed copy.
create or replace function public.return_copy(p_loan_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_loan public.loans%rowtype;
  selected_copy_id uuid;
begin
  if not private.is_active_staff() then
    raise exception 'Akun petugas tidak aktif.' using errcode = '42501';
  end if;
  select copy_id into selected_copy_id from public.loans where id = p_loan_id;
  if not found then
    raise exception 'Transaksi peminjaman tidak ditemukan.' using errcode = 'P0002';
  end if;
  perform 1 from public.book_copies where id = selected_copy_id for update;
  select * into selected_loan from public.loans where id = p_loan_id for update;
  if selected_loan.returned_at is not null then
    return selected_loan.id;
  end if;
  update public.loans
  set returned_at = now(), status = 'selesai', returned_by = auth.uid()
  where id = selected_loan.id;
  update public.book_copies set status = 'tersedia' where id = selected_copy_id;
  return selected_loan.id;
end;
$$;

create or replace function public.search_loans(
  p_query text default null,
  p_status text default 'aktif',
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with matching as (
    select record.* from public.loan_records as record
    where private.is_active_staff()
      and (
        (p_status = 'aktif' and record.returned_at is null)
        or (p_status = 'terlambat' and record.status = 'terlambat')
        or (p_status = 'selesai' and record.returned_at is not null)
        or p_status = 'semua'
      )
      and (
        nullif(trim(p_query), '') is null
        or record.copy_code ilike '%' || left(trim(p_query), 300) || '%'
        or record.title ilike '%' || left(trim(p_query), 300) || '%'
        or record.borrower_name ilike '%' || left(trim(p_query), 300) || '%'
        or record.borrower_contact ilike '%' || left(trim(p_query), 300) || '%'
      )
  ), paged as (
    select * from matching order by borrowed_at desc, id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(paged) order by borrowed_at desc, id) from paged), '[]'::jsonb),
    'total', (select count(*) from matching)
  );
$$;

-- Public visitors have no table access. These functions publish only bibliographic
-- metadata, availability counts and available shelf codes; never internal IDs of
-- staff, borrower data, loan history, or private settings.
create or replace function public.public_library_info()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select library_name from public.library_settings where id = 1; $$;

create or replace function public.search_public_catalog(
  p_query text default null,
  p_available_only boolean default false,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with matching as (
    select
      book.id as book_id, book.title, book.author, book.isbn_13,
      book.publisher, book.publish_year, category.code as category_code,
      category.name as category_name,
      count(copy.id) as total_copies,
      count(copy.id) filter (where copy.status = 'tersedia') as available_copies,
      coalesce(array_agg(distinct rack.code order by rack.code) filter (where copy.status = 'tersedia'), array[]::text[]) as rack_codes
    from public.books as book
    join public.categories as category on category.id = book.category_id
    left join public.book_copies as copy on copy.book_id = book.id
    left join public.rack_locations as rack on rack.id = copy.rack_location_id
    where nullif(trim(p_query), '') is null
      or book.title ilike '%' || left(trim(p_query), 300) || '%'
      or coalesce(book.author, '') ilike '%' || left(trim(p_query), 300) || '%'
      or coalesce(book.isbn_13, '') = regexp_replace(left(trim(p_query), 300), '[^0-9]', '', 'g')
    group by book.id, category.id
    having not coalesce(p_available_only, false) or count(copy.id) filter (where copy.status = 'tersedia') > 0
  ), paged as (
    select * from matching order by title, book_id
    limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(paged) order by title, book_id) from paged), '[]'::jsonb),
    'total', (select count(*) from matching)
  );
$$;

revoke all on function public.borrow_copy(text, text, text) from public, anon;
revoke all on function public.return_copy(uuid) from public, anon;
revoke all on function public.search_loans(text, text, integer, integer) from public, anon;
grant execute on function public.borrow_copy(text, text, text), public.return_copy(uuid), public.search_loans(text, text, integer, integer) to authenticated;
revoke all on function public.public_library_info(), public.search_public_catalog(text, boolean, integer, integer) from public;
grant execute on function public.public_library_info(), public.search_public_catalog(text, boolean, integer, integer) to anon, authenticated;
