-- Drafts are work in progress: allow a draft fill-in to be saved before shift
-- times are set. Live (and closed/expired) posts keep the migration 149 rule —
-- the constraint is re-checked on every update, so a draft still cannot go
-- live without (hours_tbd or a full time range).

alter table public.shift_posts
  drop constraint if exists shift_posts_clinic_shift_details_check;

alter table public.shift_posts
  add constraint shift_posts_clinic_shift_details_check
  check (
    coalesce(is_sourced, false) = true
    or status = 'draft'
    or (
      shift_date is not null
      and (
        (hours_tbd = true and start_time is null and end_time is null)
        or (
          hours_tbd = false
          and start_time is not null
          and end_time is not null
        )
      )
    )
  );
