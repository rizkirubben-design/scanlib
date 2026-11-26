create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

create type public.staff_role as enum ('admin', 'staff');
create type public.book_condition as enum ('baik', 'rusak_ringan', 'rusak_berat');
create type public.copy_status as enum ('tersedia', 'dipinjam', 'hilang');
create type public.label_format as enum ('qr', 'code128');
create type public.label_layout as enum ('a4_grid', 'thermal_50x30');
create type public.metadata_source as enum ('manual', 'open_library', 'google_books');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Petugas',
  role public.staff_role not null default 'staff',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_length check (char_length(trim(full_name)) between 2 and 100)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_code_format check (code ~ '^[A-Z0-9]{2,8}$'),
  constraint categories_name_length check (char_length(trim(name)) between 2 and 80)
);

create table public.rack_locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rack_locations_code_format check (code ~ '^[A-Z0-9][A-Z0-9-]{0,15}$'),
  constraint rack_locations_name_length check (name is null or char_length(trim(name)) between 2 and 80)
);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  isbn_13 text unique,
  title text not null,
  author text,
  publisher text,
  publish_year smallint,
  cover_url text,
  category_id uuid not null references public.categories(id),
  is_manual_entry boolean not null default false,
  metadata_source public.metadata_source not null default 'manual',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint books_isbn_format check (isbn_13 is null or isbn_13 ~ '^97[89][0-9]{10}$'),
  constraint books_title_length check (char_length(trim(title)) between 1 and 300),
  constraint books_author_length check (author is null or char_length(trim(author)) <= 300),
  constraint books_publisher_length check (publisher is null or char_length(trim(publisher)) <= 200),
  constraint books_publish_year_range check (publish_year is null or publish_year between 1000 and 2200),
  constraint books_cover_url_length check (cover_url is null or char_length(cover_url) <= 1000)
);

create table public.book_copies (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id),
  copy_code text not null unique,
  rack_location_id uuid not null references public.rack_locations(id),
  condition public.book_condition not null default 'baik',
  status public.copy_status not null default 'tersedia',
  is_label_printed boolean not null default false,
  label_printed_at timestamptz,
  label_print_count integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint book_copies_code_format check (copy_code ~ '^[A-Z0-9]{2,8}-[0-9]{2}-[0-9]{4}$'),
  constraint book_copies_print_count_nonnegative check (label_print_count >= 0)
);

create table public.copy_code_sequences (
  prefix text not null,
  year_2digit text not null,
  last_value integer not null default 0,
  primary key (prefix, year_2digit),
  constraint copy_code_sequences_prefix_format check (prefix ~ '^[A-Z0-9]{2,8}$'),
  constraint copy_code_sequences_year_format check (year_2digit ~ '^[0-9]{2}$'),
  constraint copy_code_sequences_value_range check (last_value between 0 and 9999)
);

create table public.library_settings (
  id smallint primary key default 1,
  library_name text not null default 'Perpustakaan',
  label_prefix text not null default 'LIB',
  code_uses_category boolean not null default true,
  default_label_format public.label_format not null default 'qr',
  default_label_layout public.label_layout not null default 'a4_grid',
  default_loan_days smallint not null default 7,
  max_books_per_borrower smallint not null default 2,
  timezone text not null default 'Asia/Jakarta',
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  constraint library_settings_singleton check (id = 1),
  constraint library_settings_name_length check (char_length(trim(library_name)) between 2 and 120),
  constraint library_settings_prefix_format check (label_prefix ~ '^[A-Z0-9]{2,8}$'),
  constraint library_settings_loan_days_range check (default_loan_days between 1 and 90),
  constraint library_settings_max_books_range check (max_books_per_borrower between 1 and 20)
);

create index books_title_trgm_idx on public.books using gin (title extensions.gin_trgm_ops);
create index books_author_trgm_idx on public.books using gin (author extensions.gin_trgm_ops);
create index books_category_id_idx on public.books(category_id);
create index book_copies_book_id_idx on public.book_copies(book_id);
create index book_copies_copy_code_trgm_idx on public.book_copies using gin (copy_code extensions.gin_trgm_ops);
create index book_copies_rack_location_id_idx on public.book_copies(rack_location_id);
create index book_copies_status_idx on public.book_copies(status);
create index book_copies_condition_idx on public.book_copies(condition);
create index book_copies_unprinted_idx on public.book_copies(is_label_printed) where is_label_printed = false;
create index profiles_role_active_idx on public.profiles(role, is_active);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

create trigger categories_set_updated_at
before update on public.categories
for each row execute function private.set_updated_at();

create trigger rack_locations_set_updated_at
before update on public.rack_locations
for each row execute function private.set_updated_at();

create trigger books_set_updated_at
before update on public.books
for each row execute function private.set_updated_at();

create trigger book_copies_set_updated_at
before update on public.book_copies
for each row execute function private.set_updated_at();

create trigger library_settings_set_updated_at
before update on public.library_settings
for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'Petugas')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

insert into public.profiles (id, full_name)
select
  existing_user.id,
  coalesce(
    nullif(trim(existing_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(existing_user.email, ''), '@', 1), ''),
    'Petugas'
  )
from auth.users as existing_user
on conflict (id) do nothing;

create or replace function private.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and is_active = true
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and is_active = true
  );
$$;

create or replace function private.is_valid_isbn13(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    value ~ '^97[89][0-9]{10}$'
    and (
      select sum(substring(value from position for 1)::integer * case when position % 2 = 1 then 1 else 3 end)
      from generate_series(1, 13) as digit(position)
    ) % 10 = 0;
$$;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.rack_locations enable row level security;
alter table public.books enable row level security;
alter table public.book_copies enable row level security;
alter table public.copy_code_sequences enable row level security;
alter table public.library_settings enable row level security;

create policy profiles_read_self_or_admin
on public.profiles for select to authenticated
using ((select auth.uid()) = id or (select private.is_admin()));

create policy categories_read_staff
on public.categories for select to authenticated
using ((select private.is_active_staff()));

create policy categories_write_admin
on public.categories for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy racks_read_staff
on public.rack_locations for select to authenticated
using ((select private.is_active_staff()));

create policy racks_write_admin
on public.rack_locations for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy books_read_staff
on public.books for select to authenticated
using ((select private.is_active_staff()));

create policy books_update_staff
on public.books for update to authenticated
using ((select private.is_active_staff()))
with check ((select private.is_active_staff()));

create policy copies_read_staff
on public.book_copies for select to authenticated
using ((select private.is_active_staff()));

create policy copies_update_staff
on public.book_copies for update to authenticated
using ((select private.is_active_staff()))
with check ((select private.is_active_staff()));

create policy settings_read_staff
on public.library_settings for select to authenticated
using ((select private.is_active_staff()));

create policy settings_update_admin
on public.library_settings for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

revoke all on table
  public.profiles,
  public.categories,
  public.rack_locations,
  public.books,
  public.book_copies,
  public.copy_code_sequences,
  public.library_settings
from anon, authenticated;
grant select on public.profiles, public.categories, public.rack_locations, public.books, public.book_copies, public.library_settings to authenticated;
grant insert, update on public.categories, public.rack_locations to authenticated;
grant update (title, author, publisher, publish_year, cover_url, category_id, updated_at) on public.books to authenticated;
grant update (rack_location_id, condition, status, is_label_printed, label_printed_at, label_print_count, updated_at) on public.book_copies to authenticated;
grant update (library_name, label_prefix, code_uses_category, default_label_format, default_label_layout, default_loan_days, max_books_per_borrower, timezone, updated_by, updated_at) on public.library_settings to authenticated;

create or replace function public.create_book_with_copies(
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
declare
  selected_book_id uuid;
  selected_category_id uuid;
  selected_prefix text;
  selected_year text;
  selected_timezone text;
  ending_sequence integer;
  starting_sequence integer;
  generated_copy_id uuid;
  generated_copy_code text;
  sequence_number integer;
begin
  if not private.is_active_staff() then
    raise exception 'Akun petugas tidak aktif.' using errcode = '42501';
  end if;

  if p_quantity < 1 or p_quantity > 100 then
    raise exception 'Jumlah eksemplar harus antara 1 dan 100.' using errcode = '22023';
  end if;

  if p_isbn_13 is not null and not private.is_valid_isbn13(p_isbn_13) then
    raise exception 'ISBN-13 tidak valid.' using errcode = '22023';
  end if;

  if char_length(trim(p_title)) < 1 or char_length(trim(p_title)) > 300 then
    raise exception 'Judul buku tidak valid.' using errcode = '22023';
  end if;

  if p_existing_book_id is null
    and not exists (select 1 from public.categories where id = p_category_id and is_active = true) then
    raise exception 'Kategori tidak tersedia.' using errcode = '22023';
  end if;

  if not exists (select 1 from public.rack_locations where id = p_rack_location_id and is_active = true) then
    raise exception 'Lokasi rak tidak tersedia.' using errcode = '22023';
  end if;

  if p_existing_book_id is not null then
    select id, category_id into selected_book_id, selected_category_id
    from public.books
    where id = p_existing_book_id;

    if selected_book_id is null then
      raise exception 'Buku tidak ditemukan.' using errcode = 'P0002';
    end if;
  elsif p_isbn_13 is not null then
    insert into public.books (
      isbn_13,
      title,
      author,
      publisher,
      publish_year,
      cover_url,
      category_id,
      is_manual_entry,
      metadata_source,
      created_by
    )
    values (
      p_isbn_13,
      trim(p_title),
      nullif(trim(p_author), ''),
      nullif(trim(p_publisher), ''),
      p_publish_year,
      nullif(trim(p_cover_url), ''),
      p_category_id,
      p_is_manual_entry,
      p_metadata_source,
      auth.uid()
    )
    on conflict (isbn_13) do update
      set isbn_13 = excluded.isbn_13
    returning id, category_id into selected_book_id, selected_category_id;
  else
    insert into public.books (
      title,
      author,
      publisher,
      publish_year,
      cover_url,
      category_id,
      is_manual_entry,
      metadata_source,
      created_by
    )
    values (
      trim(p_title),
      nullif(trim(p_author), ''),
      nullif(trim(p_publisher), ''),
      p_publish_year,
      nullif(trim(p_cover_url), ''),
      p_category_id,
      true,
      'manual',
      auth.uid()
    )
    returning id, category_id into selected_book_id, selected_category_id;
  end if;

  select
    case when settings.code_uses_category then category.code else settings.label_prefix end,
    settings.timezone
  into selected_prefix, selected_timezone
  from public.library_settings as settings
  cross join public.categories as category
  where settings.id = 1 and category.id = selected_category_id;

  selected_year := to_char(now() at time zone selected_timezone, 'YY');

  insert into public.copy_code_sequences as counter (prefix, year_2digit, last_value)
  values (selected_prefix, selected_year, p_quantity)
  on conflict (prefix, year_2digit) do update
    set last_value = counter.last_value + excluded.last_value
    where counter.last_value + excluded.last_value <= 9999
  returning last_value into ending_sequence;

  if ending_sequence is null or ending_sequence > 9999 then
    raise exception 'Urutan kode untuk kategori dan tahun ini sudah penuh.' using errcode = '22003';
  end if;

  starting_sequence := ending_sequence - p_quantity + 1;

  for sequence_number in starting_sequence..ending_sequence loop
    generated_copy_code := selected_prefix || '-' || selected_year || '-' || lpad(sequence_number::text, 4, '0');

    insert into public.book_copies (
      book_id,
      copy_code,
      rack_location_id,
      condition,
      created_by
    )
    values (
      selected_book_id,
      generated_copy_code,
      p_rack_location_id,
      p_condition,
      auth.uid()
    )
    returning id into generated_copy_id;

    book_id := selected_book_id;
    copy_id := generated_copy_id;
    copy_code := generated_copy_code;
    return next;
  end loop;
end;
$$;

create or replace function public.find_similar_books(
  p_title text,
  p_limit integer default 5
)
returns table (
  book_id uuid,
  title text,
  author text,
  isbn_13 text,
  category_id uuid,
  copy_count bigint,
  similarity_score real
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    book.id,
    book.title,
    book.author,
    book.isbn_13,
    book.category_id,
    count(copy.id),
    extensions.similarity(lower(book.title), lower(trim(p_title))) as similarity_score
  from public.books as book
  left join public.book_copies as copy on copy.book_id = book.id
  where private.is_active_staff()
    and char_length(trim(p_title)) >= 3
    and (
      extensions.similarity(lower(book.title), lower(trim(p_title))) >= 0.25
      or book.title ilike '%' || trim(p_title) || '%'
    )
  group by book.id
  order by similarity_score desc, book.title
  limit least(greatest(p_limit, 1), 10);
$$;

create or replace function public.search_catalog(
  p_query text default null,
  p_category_id uuid default null,
  p_rack_location_id uuid default null,
  p_condition public.book_condition default null,
  p_status public.copy_status default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  book_id uuid,
  title text,
  author text,
  isbn_13 text,
  cover_url text,
  category_code text,
  category_name text,
  total_copies bigint,
  available_copies bigint,
  unprinted_copies bigint,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with matching_books as (
    select book.id
    from public.books as book
    where private.is_active_staff()
      and (p_category_id is null or book.category_id = p_category_id)
      and (
        nullif(trim(p_query), '') is null
        or book.title ilike '%' || trim(p_query) || '%'
        or coalesce(book.author, '') ilike '%' || trim(p_query) || '%'
        or coalesce(book.isbn_13, '') = regexp_replace(trim(p_query), '[^0-9]', '', 'g')
        or exists (
          select 1 from public.book_copies as searched_copy
          where searched_copy.book_id = book.id
            and searched_copy.copy_code ilike '%' || trim(p_query) || '%'
        )
      )
      and (
        p_rack_location_id is null
        or exists (
          select 1 from public.book_copies as rack_copy
          where rack_copy.book_id = book.id and rack_copy.rack_location_id = p_rack_location_id
        )
      )
      and (
        p_condition is null
        or exists (
          select 1 from public.book_copies as condition_copy
          where condition_copy.book_id = book.id and condition_copy.condition = p_condition
        )
      )
      and (
        p_status is null
        or exists (
          select 1 from public.book_copies as status_copy
          where status_copy.book_id = book.id and status_copy.status = p_status
        )
      )
  ),
  counted as (
    select count(*)::bigint as value from matching_books
  )
  select
    book.id,
    book.title,
    book.author,
    book.isbn_13,
    book.cover_url,
    category.code,
    category.name,
    count(copy.id),
    count(copy.id) filter (where copy.status = 'tersedia'),
    count(copy.id) filter (where copy.is_label_printed = false),
    counted.value
  from matching_books
  join public.books as book on book.id = matching_books.id
  join public.categories as category on category.id = book.category_id
  left join public.book_copies as copy on copy.book_id = book.id
  cross join counted
  group by book.id, category.id, counted.value
  order by book.created_at desc, book.title
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$$;

create or replace function public.update_book_copy(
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
  if not private.is_active_staff() then
    raise exception 'Akun petugas tidak aktif.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.rack_locations where id = p_rack_location_id and is_active = true) then
    raise exception 'Lokasi rak tidak tersedia.' using errcode = '22023';
  end if;

  update public.book_copies
  set rack_location_id = p_rack_location_id,
      condition = p_condition,
      status = p_status
  where id = p_copy_id;

  if not found then
    raise exception 'Eksemplar tidak ditemukan.' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.mark_labels_printed(p_copy_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
begin
  if not private.is_active_staff() then
    raise exception 'Akun petugas tidak aktif.' using errcode = '42501';
  end if;

  if coalesce(array_length(p_copy_ids, 1), 0) < 1 or array_length(p_copy_ids, 1) > 200 then
    raise exception 'Pilih antara 1 dan 200 label.' using errcode = '22023';
  end if;

  update public.book_copies
  set is_label_printed = true,
      label_printed_at = now(),
      label_print_count = label_print_count + 1
  where id = any(p_copy_ids);

  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.create_book_with_copies(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) from public, anon;
revoke all on function public.find_similar_books(text, integer) from public, anon;
revoke all on function public.search_catalog(text, uuid, uuid, public.book_condition, public.copy_status, integer, integer) from public, anon;
revoke all on function public.update_book_copy(uuid, uuid, public.book_condition, public.copy_status) from public, anon;
revoke all on function public.mark_labels_printed(uuid[]) from public, anon;

grant execute on function public.create_book_with_copies(uuid, text, text, text, text, smallint, text, uuid, uuid, public.book_condition, integer, boolean, public.metadata_source) to authenticated;
grant execute on function public.find_similar_books(text, integer) to authenticated;
grant execute on function public.search_catalog(text, uuid, uuid, public.book_condition, public.copy_status, integer, integer) to authenticated;
grant execute on function public.update_book_copy(uuid, uuid, public.book_condition, public.copy_status) to authenticated;
grant execute on function public.mark_labels_printed(uuid[]) to authenticated;

insert into public.library_settings (id) values (1)
on conflict (id) do nothing;

insert into public.categories (code, name)
values
  ('UMU', 'Umum'),
  ('PSI', 'Psikologi'),
  ('REF', 'Referensi')
on conflict (code) do nothing;

insert into public.rack_locations (code, name)
values
  ('A1', 'Rak A1'),
  ('A2', 'Rak A2'),
  ('B1', 'Rak B1')
on conflict (code) do nothing;
