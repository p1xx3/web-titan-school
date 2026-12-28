begin;
create schema if not exists wt_rank_private;
revoke all on schema wt_rank_private from public,anon;
grant usage on schema wt_rank_private to authenticated;
create or replace function wt_rank_private.scores()
returns jsonb language sql stable security definer set search_path = ''
as $$
with credits as (
 select d.user_id,i.id, i.xp, min(d.done_at) as earned, false as practice
 from public.item_done d join public.items i on i.id=d.item_id
 where i.kind='lesson' group by d.user_id,i.id,i.xp
 union all
 select h.user_id,i.id,i.xp,min(h.created_at),true
 from public.hw_submissions h join public.items i on i.id=h.item_id
 where i.kind='homework' and h.status='accepted' group by h.user_id,i.id,i.xp
), totals as (
 select p.id,coalesce(sum(c.xp),0) as xp,
 coalesce(sum(c.xp) filter(where c.earned>=w.start_at),0) as week_xp,
 count(*) filter(where c.practice) as tasks,
 count(*) filter(where c.practice and c.earned>=w.start_at) as week_tasks
 from public.profiles p
 cross join (select date_trunc('week',now() at time zone 'Asia/Krasnoyarsk') at time zone 'Asia/Krasnoyarsk' as start_at) w
 left join credits c on c.user_id=p.id
 where not coalesce(p.is_admin,false) and exists(select 1 from public.profiles viewer where viewer.id=auth.uid() and coalesce(auth.jwt()->>'is_anonymous','false')='false')
 group by p.id
)
select coalesce(jsonb_agg(jsonb_build_object(
 'alias','Титан '||upper(left(md5('wt-alias-'||id::text),7)),
 'mine',id=auth.uid(),'xp',xp,'week_xp',week_xp,'tasks',tasks,'week_tasks',week_tasks
)), '[]'::jsonb) from totals;
$$;
revoke all on function wt_rank_private.scores() from public,anon;
grant execute on function wt_rank_private.scores() to authenticated;
create or replace function public.wt_ranking()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select wt_rank_private.scores() $$;
revoke all on function public.wt_ranking() from public,anon;
grant execute on function public.wt_ranking() to authenticated;
notify pgrst,'reload schema';

commit;
