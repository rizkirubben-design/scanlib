-- Replace the private implementation in place; the admin-only wrapper and grants stay unchanged.
create or replace function private.create_book_with_copies_impl(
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
  else
    -- NULL ISBNs are distinct in the unique index. An ISBN-less title can
    -- still have catalog metadata instead of being a manual entry.
    if p_isbn_13 is null and (p_metadata_source is null or p_metadata_source not in ('slims', 'sibi')) then
      p_is_manual_entry := true;
      p_metadata_source := 'manual';
    end if;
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
