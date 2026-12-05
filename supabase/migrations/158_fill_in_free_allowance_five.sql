-- Raise the free fill-in allowance from 2 to 5 posts (per clinic; per location for groups).
-- Mirrors FILL_IN_FREE_POSTS_PER_CLINIC in packages/config/src/billing.ts.

create or replace function public.fill_in_free_allowance()
returns int
language sql
immutable
as $$
  select 5;
$$;
