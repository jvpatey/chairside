-- Fix: z_charge_fill_in_on_live ran BEFORE INSERT on shift_posts and wrote a
-- fill_in_credit_ledger row pointing at the new shift id before that shift row existed.
-- The foreign key then failed ("shift_post_id is not present in table shift_posts"),
-- so no new fill-in could publish. Running the charge AFTER the row is written fixes it.
-- Raising "No fill-in credits left" in an AFTER trigger still aborts the insert.

drop trigger if exists z_charge_fill_in_on_live on public.shift_posts;
create trigger z_charge_fill_in_on_live
  after insert or update on public.shift_posts
  for each row
  execute function public.charge_fill_in_on_live();
