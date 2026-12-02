-- In-app account deletion (Apple guideline 5.1.1(v), Google Play account
-- deletion policy). The mobile app calls `rpc('delete_my_account')`.
--
-- Runs as the function owner so it can remove the auth.users row; it only
-- ever acts on the caller (auth.uid()). The user's own rows are removed first
-- so a table whose foreign key has no ON DELETE CASCADE cannot block it.
-- Each table is guarded with to_regclass so a missing table is skipped.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  if to_regclass('public.saved_items') is not null then
    execute 'delete from public.saved_items where user_id = $1' using uid;
  end if;
  if to_regclass('public.push_tokens') is not null then
    execute 'delete from public.push_tokens where user_id = $1' using uid;
  end if;
  if to_regclass('public.student_cards') is not null then
    execute 'delete from public.student_cards where user_id = $1' using uid;
  end if;
  if to_regclass('public.analytics_events') is not null then
    execute 'delete from public.analytics_events where user_id = $1' using uid;
  end if;
  if to_regclass('public.student_profiles') is not null then
    execute 'delete from public.student_profiles where user_id = $1' using uid;
  end if;
  if to_regclass('public.profiles') is not null then
    execute 'delete from public.profiles where id = $1' using uid;
  end if;

  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
