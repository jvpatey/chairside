-- Migration 160 reintroduced null checks on snapshot columns for application
-- inserts. Those columns are filled by snapshot_application_on_insert() BEFORE
-- RLS WITH CHECK runs, so any worker with a filled-out profile fails insert
-- (same class of bug fixed in 030). Keep sourced + deleted-account guards;
-- drop the null snapshot checks and restore screening_submitted.

drop policy if exists "Workers insert own applications" on public.applications;

create policy "Workers insert own applications"
  on public.applications for insert
  with check (
    auth.uid() = worker_id
    and status in ('applied', 'screening_submitted')
    and (
      (
        job_post_id is not null
        and shift_post_id is null
        and exists (
          select 1 from public.job_posts
          where job_posts.id = job_post_id
            and job_posts.status = 'live'
            and coalesce(job_posts.is_sourced, false) = false
            and job_posts.clinic_account_deleted_at is null
        )
      )
      or (
        shift_post_id is not null
        and job_post_id is null
        and exists (
          select 1 from public.shift_posts
          where shift_posts.id = shift_post_id
            and shift_posts.status = 'live'
            and coalesce(shift_posts.is_sourced, false) = false
            and shift_posts.clinic_account_deleted_at is null
        )
      )
    )
  );
