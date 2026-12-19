begin;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 100),
  phone text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  email text not null check (char_length(email) between 3 and 254),
  company text not null check (char_length(company) between 1 and 150),
  industry text not null check (char_length(industry) between 1 and 100),
  turnover text not null check (char_length(turnover) between 1 and 100),
  goal text not null check (char_length(goal) between 8 and 1500),
  status text not null default 'new' check (status in ('new', 'called', 'meeting', 'closed')),
  priority text check (priority in ('hot', 'warm', 'cold')),
  ai_reason text,
  ai_opener text,
  ai_status text not null default 'pending' check (ai_status in ('pending', 'done', 'failed')),
  ai_attempts integer not null default 0,
  ai_next_at timestamptz default now(),
  telegram_status text not null default 'pending' check (telegram_status in ('pending', 'done', 'failed')),
  telegram_attempts integer not null default 0,
  telegram_next_at timestamptz default now(),
  telegram_sent_at timestamptz,
  telegram_message_id bigint,
  due_at timestamptz generated always as (least(ai_next_at, telegram_next_at)) stored,
  lease_token uuid,
  lease_until timestamptz
);

create index leads_recent_idx on public.leads (created_at desc, id desc);
create index leads_due_idx on public.leads (due_at) where due_at is not null;

create table public.lead_status_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  changed_at timestamptz not null default now(),
  from_status text,
  to_status text not null check (to_status in ('new', 'called', 'meeting', 'closed'))
);

create index lead_status_history_lead_idx on public.lead_status_history (lead_id, changed_at);

create table public.rate_limits (
  bucket text primary key,
  attempts integer not null,
  expires_at timestamptz not null
);

alter table public.leads enable row level security;
alter table public.lead_status_history enable row level security;
alter table public.rate_limits enable row level security;

revoke all on public.leads, public.lead_status_history, public.rate_limits from public, anon, authenticated;
grant select, insert, update on public.leads, public.lead_status_history, public.rate_limits to service_role;

create function public.record_lead_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_status_history (lead_id, to_status) values (new.id, new.status);
  elsif new.status is distinct from old.status then
    insert into public.lead_status_history (lead_id, from_status, to_status)
      values (new.id, old.status, new.status);
  end if;
  return new;
end;
$$;

create trigger record_lead_status
after insert or update of status on public.leads
for each row execute function public.record_lead_status();

create function public.take_rate_limit(p_bucket text, p_limit integer, p_seconds integer)
returns integer language plpgsql set search_path = '' as $$
declare
  attempt_count integer;
  expiry timestamptz;
begin
  insert into public.rate_limits as limits (bucket, attempts, expires_at)
  values (p_bucket, 1, now() + make_interval(secs => p_seconds))
  on conflict (bucket) do update set
    attempts = case when limits.expires_at <= now() then 1 else least(limits.attempts + 1, p_limit + 1) end,
    expires_at = case when limits.expires_at <= now() then excluded.expires_at else limits.expires_at end
  returning attempts, expires_at into attempt_count, expiry;

  if attempt_count > p_limit then
    return greatest(1, ceil(extract(epoch from (expiry - now())))::integer);
  end if;
  return 0;
end;
$$;

create function public.claim_lead_jobs(p_id uuid default null, p_limit integer default 1)
returns setof public.leads language sql set search_path = '' as $$
  with ready as (
    select id from public.leads
    where due_at <= now() and (lease_until is null or lease_until <= now())
      and (p_id is null or id = p_id)
    order by telegram_sent_at nulls first, due_at, created_at
    limit greatest(1, least(p_limit, 5))
    for update skip locked
  )
  update public.leads as leads
    set lease_until = now() + interval '30 seconds', lease_token = gen_random_uuid()
  from ready where leads.id = ready.id returning leads.*;
$$;

create function public.retry_lead_job(p_id uuid, p_kind text)
returns boolean language sql set search_path = '' as $$
  with retried as (
    update public.leads set
      ai_next_at = case when p_kind = 'ai' then now() else ai_next_at end,
      ai_status = case when p_kind = 'ai' then 'pending' else ai_status end,
      ai_attempts = case when p_kind = 'ai' then 0 else ai_attempts end,
      telegram_next_at = case when p_kind = 'telegram' then now() else telegram_next_at end,
      telegram_status = case when p_kind = 'telegram' then 'pending' else telegram_status end,
      telegram_attempts = case when p_kind = 'telegram' then 0 else telegram_attempts end
    where id = p_id and (lease_until is null or lease_until <= now())
      and ((p_kind = 'ai' and ai_status = 'failed') or
           (p_kind = 'telegram' and telegram_status = 'failed'))
    returning id
  )
  select exists (select 1 from retried);
$$;

create function public.list_inbox(p_query text, p_status text, p_priority text, p_sort text, p_page integer, p_size integer)
returns jsonb language sql stable set search_path = '' as $$
  with filtered as (
    select id, created_at, name, phone, email, company, industry, turnover, goal,
           status, priority, ai_reason, ai_opener, ai_status, telegram_status, telegram_sent_at
    from public.leads
    where (p_status is null or status = p_status)
      and (p_priority is null or priority = p_priority)
      and (p_query = '' or strpos(lower(concat_ws(' ', name, company, email, phone, industry)), lower(p_query)) > 0)
  ),
  ordered as (
    select *,
      case when p_sort = 'priority' then
        case priority when 'hot' then 1 when 'warm' then 2 when 'cold' then 3 else 4 end
      else 0 end as sort_rank
    from filtered
    order by sort_rank, created_at desc, id desc
    limit p_size offset ((p_page - 1) * p_size)
  )
  select jsonb_build_object(
    'leads', coalesce(
      (select jsonb_agg(to_jsonb(ordered) - 'sort_rank' order by sort_rank, created_at desc, id desc) from ordered),
      '[]'::jsonb
    ),
    'count', (select count(*) from filtered),
    'stats', (select jsonb_build_object(
      'total', count(*),
      'new', count(*) filter (where status = 'new'),
      'meetings', count(*) filter (where status = 'meeting')
    ) from public.leads)
  );
$$;

revoke execute on function public.record_lead_status(), public.take_rate_limit(text, integer, integer),
  public.claim_lead_jobs(uuid, integer), public.retry_lead_job(uuid, text),
  public.list_inbox(text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_rate_limit(text, integer, integer),
  public.claim_lead_jobs(uuid, integer), public.retry_lead_job(uuid, text),
  public.list_inbox(text, text, text, text, integer, integer) to service_role;

notify pgrst, 'reload schema';
commit;
