-- Development seed intentionally contains configuration only.
-- Catalog figures must always come from books entered by library staff.

insert into public.library_settings (id, library_name, label_prefix)
values (1, 'Perpustakaan', 'LIB')
on conflict (id) do update
set library_name = excluded.library_name,
    label_prefix = excluded.label_prefix;

insert into public.categories (code, name)
values
  ('UMU', 'Umum'),
  ('PSI', 'Psikologi'),
  ('REF', 'Referensi')
on conflict (code) do update set name = excluded.name;

insert into public.rack_locations (code, name)
values
  ('A1', 'Rak A1'),
  ('A2', 'Rak A2'),
  ('B1', 'Rak B1')
on conflict (code) do update set name = excluded.name;
