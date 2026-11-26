begin;
select plan(8);

select has_table('public', 'books', 'books table exists');
select has_table('public', 'book_copies', 'book_copies table exists');
select has_table('public', 'library_settings', 'library_settings table exists');
select has_function('public', 'create_book_with_copies', 'atomic inventory function exists');
select has_function('public', 'search_catalog', 'catalog search function exists');
select col_is_unique('public', 'books', 'isbn_13', 'ISBN-13 is unique');
select col_is_unique('public', 'book_copies', 'copy_code', 'copy code is unique');
select policies_are('public', 'books', array['books_read_staff', 'books_update_admin'], 'books policies are explicit');

select * from finish();
rollback;
