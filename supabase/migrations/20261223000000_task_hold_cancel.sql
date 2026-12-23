/*
 * Tasks can be put on hold or cancelled. A cancelled task is closed like a completed one; one on hold is still
 * somebody's, but is not called due or late, so the 9:00 notice leaves both out.
 *
 * Run this before the app version that needs it goes live: until then the database refuses the two new statuses.
 */

alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks add constraint tasks_status_check
  check (status in ('to_begin', 'in_progress', 'on_hold', 'in_review', 'completed', 'cancelled'));

-- As in 20261119000000_push_notifications.sql, except that a cancelled task handed to someone is not announced as new work.
-- Putting a task on hold or cancelling it leaves a remark, and the others on the task are told through that.
create or replace function private.notify_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor text := public.current_employee_id();
  actor_name text;
  client_name text;
  about text;
  link text := '/tasks?open=' || new.id;
  remark jsonb;
  remark_by text;
  remark_line text;
  by_line text;
  told text[] := '{}';
begin
  select name into actor_name from public.employees where id = actor;
  select name into client_name from public.clients where id = new.client_id;
  about := new.title || coalesce(' · ' || client_name, '');

  -- A remark saved with this change (a reassignment or a send-back often comes with one).
  if tg_op = 'UPDATE' and jsonb_array_length(new.remarks) > jsonb_array_length(old.remarks) then
    remark := new.remarks -> (jsonb_array_length(new.remarks) - 1);
    remark_by := remark ->> 'by';
    remark_line := coalesce((select name from public.employees where id = remark_by) || ': ', '') || coalesce(remark ->> 'text', '');
  end if;
  -- "By <name>", unless their own remark already says who it was.
  by_line := case when remark_line is not null and remark_by is not distinct from actor then null else actor_name end;

  -- Given to someone: a new task, or one reassigned to them.
  if (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) and new.assignee_id is distinct from actor and new.status not in ('completed', 'cancelled') then
    perform private.send_push(
      array[new.assignee_id],
      case when tg_op = 'INSERT' then 'New task for you' else 'Task passed to you' end,
      concat_ws(E'\n', about || ' · due ' || private.short_date(new.due_date), 'From ' || by_line, remark_line),
      link, 'task-' || new.id);
    told := told || new.assignee_id;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'in_review' and new.assigned_by_id is distinct from actor and not new.assigned_by_id = any (told) then
      perform private.send_push(array[new.assigned_by_id], 'Ready for review',
        concat_ws(E'\n', about, 'Marked by ' || by_line, remark_line), link, 'task-' || new.id);
      told := told || new.assigned_by_id;
    elsif old.status = 'in_review' and new.status in ('completed', 'to_begin', 'in_progress')
          and new.assignee_id is distinct from actor and not new.assignee_id = any (told) then
      perform private.send_push(array[new.assignee_id],
        case when new.status = 'completed' then 'Task approved' else 'Task sent back' end,
        concat_ws(E'\n', about, 'By ' || by_line, remark_line), link, 'task-' || new.id);
      told := told || new.assignee_id;
    end if;
  end if;

  -- A remark on its own: the others on the task hear about it.
  if remark_line is not null then
    perform private.send_push(
      array(
        select distinct x from unnest(array[new.assignee_id, new.assigned_by_id]) x
         where x is distinct from remark_by and x is distinct from actor and not x = any (told)
      ),
      'Remark on ' || new.title, remark_line, link, 'task-' || new.id || '-remark');
  end if;

  return null;
end;
$$;

-- As in 20261119000000_push_notifications.sql, except that tasks on hold or cancelled are not counted as due or overdue.
create or replace function private.push_digest(p_today date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  since date;
  e record;
  due_titles text[];
  due_count int;
  late_count int;
  rem text[];
  body text;
begin
  if private.is_off_day(today) then
    return;
  end if;
  -- The last working day: reminders that started since then are included today.
  since := today - 1;
  while since > today - 14 and private.is_off_day(since) loop
    since := since - 1;
  end loop;

  for e in
    select distinct emp.id from public.employees emp join public.push_subscriptions s on s.employee_id = emp.id where emp.active
  loop
    select array_agg(t.title order by t.priority = 'urgent' desc, t.priority = 'high' desc, t.title), count(*)
      into due_titles, due_count
      from public.tasks t
     where t.assignee_id = e.id and t.status not in ('completed', 'on_hold', 'cancelled') and t.due_date = today;
    select count(*) into late_count
      from public.tasks t
     where t.assignee_id = e.id and t.status not in ('completed', 'on_hold', 'cancelled') and t.due_date < today;

    if due_count > 0 or late_count > 0 then
      body := concat_ws(E'\n',
        case when due_count > 0 then due_count || ' due today: ' || array_to_string(due_titles[1:3], ', ') || case when due_count > 3 then '…' else '' end end,
        case when late_count > 0 then late_count || ' overdue' end);
      perform private.send_push(array[e.id], 'Your tasks today', body,
        case when due_count > 0 then '/tasks?due=today' else '/tasks?due=late' end, 'digest-tasks');
    end if;

    -- Reminders whose notice period started, or whose day came, since the last working day.
    select array_agg(line order by on_day, line) into rem
      from (
        select distinct r.title || case when o = today then ' · today' else ' · ' || private.short_date(o) end as line, o as on_day
          from public.reminders r
          cross join generate_series(since + 1, today, interval '1 day') g(day)
          cross join lateral (values (g.day::date), (g.day::date + r.notify_days)) occ(o)
         where (r.for_id is null or r.for_id = e.id)
           and private.reminder_on(r, occ.o)
           and (occ.o = g.day::date or occ.o >= today)
           and not (to_char(occ.o, 'YYYY-MM-DD') = any (r.done))
      ) x;

    if rem is not null then
      perform private.send_push(array[e.id],
        case when cardinality(rem) = 1 then 'Reminder' else cardinality(rem) || ' reminders' end,
        array_to_string(rem[1:4], E'\n') || case when cardinality(rem) > 4 then E'\n…' else '' end,
        '/calendar', 'digest-reminders');
    end if;
  end loop;
end;
$$;
