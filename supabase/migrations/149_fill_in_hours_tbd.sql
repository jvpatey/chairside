-- Clinic fill-ins may post with hours "to be discussed" instead of a start/end time.
-- Date is still required. Sourced listings are unchanged (times already optional).

alter table public.shift_posts
  add column if not exists hours_tbd boolean not null default false;

alter table public.shift_posts
  drop constraint if exists shift_posts_clinic_shift_details_check;

alter table public.shift_posts
  add constraint shift_posts_clinic_shift_details_check
  check (
    coalesce(is_sourced, false) = true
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
