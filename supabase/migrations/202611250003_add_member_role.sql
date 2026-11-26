-- Commit this enum extension before the following migration uses the new value.
alter type public.staff_role add value if not exists 'member';
