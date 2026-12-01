-- Inventory corrections do not change copy codes, counters, provenance or loan history.
-- Include returned loans in per-copy history checks (the open-loan index is partial).
create index loans_copy_id_idx on public.loans(copy_id);

create function public.update_book_metadata(
  p_book_id uuid, p_isbn_13 text, p_title text, p_author text, p_publisher text,
  p_publish_year smallint, p_category_id uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  current_category uuid;
begin
  if not private.is_admin() then
    raise exception 'Inventaris hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  select category_id into current_category from public.books where id = p_book_id for update;
  if not found then
    raise exception 'Judul tidak ditemukan.' using errcode = 'P0002';
  end if;
  if p_isbn_13 is not null and not private.is_valid_isbn13(p_isbn_13) then
    raise exception 'ISBN-13 tidak valid.' using errcode = '22023';
  end if;
  -- An inactive category may be kept, but not newly assigned.
  if p_category_id is distinct from current_category and not exists (
    select 1 from public.categories where id = p_category_id and is_active
  ) then
    raise exception 'Pilih kategori yang masih aktif.' using errcode = '22023';
  end if;

  update public.books set isbn_13 = p_isbn_13, title = trim(p_title), author = nullif(trim(p_author), ''),
    publisher = nullif(trim(p_publisher), ''), publish_year = p_publish_year, category_id = p_category_id
  where id = p_book_id;
exception when unique_violation then
  raise exception 'ISBN sudah dipakai judul lain. Periksa edisi di katalog; kedua judul tidak digabung.' using errcode = '23505';
end;
$$;

create function public.delete_book_copy(p_book_id uuid, p_copy_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  copy_status public.copy_status;
begin
  if not private.is_admin() then
    raise exception 'Inventaris hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  select status into copy_status from public.book_copies
    where id = p_copy_id and book_id = p_book_id for update;
  if not found then
    raise exception 'Eksemplar tidak ditemukan pada judul ini.' using errcode = 'P0002';
  end if;
  if copy_status = 'dipinjam' then
    raise exception 'Eksemplar sedang dipinjam dan tidak dapat dihapus.' using errcode = '22023';
  end if;
  delete from public.book_copies where id = p_copy_id and book_id = p_book_id;
exception when foreign_key_violation then
  -- loans.copy_id is restrictive, including already returned loans.
  raise exception 'Eksemplar memiliki riwayat peminjaman dan tidak dapat dihapus.' using errcode = '23503';
end;
$$;

create function public.delete_empty_book(p_book_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Inventaris hanya dapat dikelola oleh admin.' using errcode = '42501';
  end if;
  -- The restrictive book_copies.book_id FK also protects concurrent intakes. Never cascade.
  delete from public.books where id = p_book_id;
  if not found then
    raise exception 'Judul tidak ditemukan.' using errcode = 'P0002';
  end if;
exception when foreign_key_violation then
  raise exception 'Judul masih memiliki eksemplar. Hapus eksemplar yang dimaksud satu per satu terlebih dahulu.' using errcode = '23503';
end;
$$;

revoke all on function public.update_book_metadata(uuid, text, text, text, text, smallint, uuid),
  public.delete_book_copy(uuid, uuid), public.delete_empty_book(uuid) from public, anon;
grant execute on function public.update_book_metadata(uuid, text, text, text, text, smallint, uuid),
  public.delete_book_copy(uuid, uuid), public.delete_empty_book(uuid) to authenticated;
