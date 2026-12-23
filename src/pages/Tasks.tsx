import { ArrowRightLeft, CheckCircle2, ListTodo, Pause, Pencil, Play, Plus, RotateCcw, Search, Send, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Due, RecurringTag } from '../components/bits'
import { Avatar, Badge, Button, Card, Drawer, Empty, Field, IconButton, Input, Modal, PageHeader, Person, Progress, Segmented, Select, StatusSelect, Td, Textarea, Th, TONE_BAR } from '../components/ui'
import { DUE_SPANS, dueMatches, readDueFilter, spanLabel, type DateRange, type DueFilter } from '../lib/duePeriod'
import { addDays, cn, fmtDate, todayISO } from '../lib/format'
import { DEPARTMENTS, PRIORITIES, PRIORITY_ORDER, TASK_STATUS, TASK_STATUS_ORDER, options } from '../lib/meta'
import { isLate, isOpen, isRunning } from '../lib/taskStatus'
import { can, pickable, useCurrentUser, useLookup, useStore, useVisibleTasks } from '../store'
import type { Department, Priority, Recurrence, Task, TaskStatus } from '../types'

function progressTone(t: Task) {
  return t.status === 'completed' ? 'green' : !isRunning(t) ? 'neutral' : isLate(t) ? 'red' : t.status === 'in_review' ? 'amber' : 'blue'
}

/** Heads move a task anywhere. Its assignee starts it, puts it on hold and takes it as far as "awaiting approval"; approving, cancelling and reopening are a head's. */
function canMove(t: Task, to: TaskStatus, who: { head: boolean; mine: boolean }) {
  if (t.status === to) return false
  if (who.head) return true
  return who.mine && isOpen(t) && t.status !== 'in_review' && isOpen({ status: to })
}

/** The remark a change of status leaves when the person moving it doesn't write one. */
function moveRemark(from: TaskStatus, to: TaskStatus) {
  if (to === 'in_review') return 'Submitted for approval.'
  if (to === 'on_hold') return 'Put on hold.'
  if (to === 'cancelled') return 'Cancelled.'
  if (from === 'cancelled') return 'Reopened.'
  if (from === 'in_review') return to === 'completed' ? 'Approved.' : 'Sent back for changes.'
  return from === 'on_hold' && to !== 'completed' ? 'Taken off hold.' : ''
}

/** Change a task's status from the board or the drawer: progress follows, and the remark the buttons leave is left here too. */
function useMoveTask() {
  const updateTask = useStore((s) => s.updateTask)
  const addTaskRemark = useStore((s) => s.addTaskRemark)
  return (t: Task, to: TaskStatus, text?: string) => {
    // Coming back from being finished or called off, there is something left to do. A cancelled task keeps the progress it had.
    const back = t.status === 'in_review' || !isOpen(t)
    const progress =
      to === 'to_begin' ? 0 : to === 'in_review' || to === 'completed' ? 100 : to !== 'cancelled' && back ? Math.min(t.progress, 80) : t.progress
    const remark = text?.trim() || moveRemark(t.status, to)
    if (remark) addTaskRemark(t.id, remark)
    updateTask(t.id, { status: to, progress })
  }
}

/** Hand one task, or all of someone's open tasks, to another person. Each task gets a remark saying so. */
function ReassignForm({ tasks, onClose }: { tasks: Task[]; onClose: () => void }) {
  const employees = useStore((s) => s.employees)
  const reassignTasks = useStore((s) => s.reassignTasks)
  const { emp } = useLookup()
  const from = [...new Set(tasks.map((t) => t.assigneeId))]
  const people = pickable(employees).filter((e) => !(from.length === 1 && e.id === from[0]))
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const one = tasks.length === 1
  const who = from.length === 1 ? (emp(from[0])?.name ?? 'someone') : 'several people'

  const save = () => {
    if (!to) return
    reassignTasks(
      tasks.map((t) => t.id),
      to,
      note,
    )
    onClose()
  }

  return (
    <Modal
      title={one ? 'Reassign task' : `Reassign ${tasks.length} open tasks`}
      subtitle={one ? `${tasks[0].title} · now with ${who}` : `Now with ${who}. Progress, due dates and remarks stay as they are.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={<ArrowRightLeft size={15} />} onClick={save} disabled={!to}>
            Reassign
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Give to">
          <Select value={to} onChange={(e) => setTo(e.target.value)} autoFocus>
            <option value="" disabled>
              Choose a person
            </option>
            {people.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} — {e.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Why" hint="optional, goes in the remarks">
          <Input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="e.g. On leave this week" />
        </Field>
        {!one && (
          <ul className="scroll-thin max-h-48 space-y-1 overflow-y-auto rounded-lg bg-ink-50 p-2 text-[13px] ring-1 ring-ink-200/70">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-1">
                <span className="truncate font-semibold text-ink-800">{t.title}</span>
                <span className="shrink-0 text-xs">
                  <Due date={t.dueDate} done={!isRunning(t)} compact />
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-ink-500">Each task gets a remark saying who it moved from and to, so the new person sees why.</p>
      </div>
    </Modal>
  )
}

/** Assigns a new task, or, given one, edits it. A change of assignee goes through Reassign, which notes it on the task. */
function TaskForm({ task, onClose }: { task?: Task; onClose: () => void }) {
  const addTask = useStore((s) => s.addTask)
  const updateTask = useStore((s) => s.updateTask)
  const everyone = useStore((s) => s.employees)
  const employees = useMemo(() => pickable(everyone), [everyone])
  const clients = useStore((s) => s.clients)
  const [f, setF] = useState({
    title: task?.title ?? '',
    description: task?.description ?? '',
    clientId: task?.clientId ?? '',
    department: task?.department ?? ('gst' as Department),
    assigneeId: task?.assigneeId ?? employees.find((e) => e.role === 'trainee')?.id ?? employees[0]?.id ?? '',
    priority: task?.priority ?? ('medium' as Priority),
    dueDate: task?.dueDate ?? addDays(todayISO(), 7),
    recurring: (task?.recurring ?? '') as Recurrence | '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const valid = f.title.trim() && f.dueDate && f.assigneeId

  const save = () => {
    if (!valid) return
    const fields = {
      title: f.title.trim(),
      description: f.description.trim() || undefined,
      clientId: f.clientId || undefined,
      department: f.department,
      priority: f.priority,
      dueDate: f.dueDate,
      recurring: f.recurring || undefined,
    }
    if (task) updateTask(task.id, fields)
    else addTask({ ...fields, assigneeId: f.assigneeId, status: 'to_begin', progress: 0 })
    onClose()
  }

  return (
    <Modal
      wide
      title={task ? 'Edit task' : 'Assign a task'}
      subtitle={task ? 'Progress, status and remarks stay as they are.' : "The assignee reports progress and remarks; you approve when it's done."}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={!valid}>
            {task ? 'Save changes' : 'Assign task'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What needs to be done" className="sm:col-span-2">
          <Input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. GSTR-1 for September" autoFocus />
        </Field>
        <Field label="Client" hint="optional">
          <Select value={f.clientId} onChange={(e) => set('clientId', e.target.value)}>
            <option value="">Internal / no client</option>
            {clients
              .filter((c) => c.active || c.id === task?.clientId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Work head">
          <Select value={f.department} onChange={(e) => set('department', e.target.value as Department)}>
            {options(DEPARTMENTS).map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        {!task && (
          <Field label="Assign to">
            <Select value={f.assigneeId} onChange={(e) => set('assigneeId', e.target.value)}>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} — {e.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Priority">
          <Select value={f.priority} onChange={(e) => set('priority', e.target.value as Priority)}>
            {PRIORITY_ORDER.map((p) => (
              <option key={p} value={p}>
                {PRIORITIES[p].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date">
          <Input type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
        </Field>
        <Field label="Repeats">
          <Select value={f.recurring} onChange={(e) => set('recurring', e.target.value as Recurrence | '')}>
            <option value="">Does not repeat</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="yearly">Yearly</option>
          </Select>
        </Field>
        <Field label="Notes" hint="optional" className="sm:col-span-2">
          <Textarea value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Anything the assignee should know before starting" />
        </Field>
      </div>
    </Modal>
  )
}

/** Take a task off the list for good: one made by mistake, or work the client no longer wants. */
function DeleteTask({ task, onClose, onDeleted }: { task: Task; onClose: () => void; onDeleted: () => void }) {
  const deleteTask = useStore((s) => s.deleteTask)
  const { emp } = useLookup()
  const remarks = task.remarks.length
  return (
    <Modal
      title="Delete this task?"
      subtitle={task.title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="danger"
            icon={<Trash2 size={15} />}
            onClick={() => {
              deleteTask(task.id)
              onDeleted()
            }}
          >
            Delete task
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-700">
        It goes from {emp(task.assigneeId)?.name ?? 'the assignee'}'s list and from the client's work history
        {remarks > 0 && `, with its ${remarks} remark${remarks === 1 ? '' : 's'}`}
. This cannot be undone. To keep a record of it, mark it completed or cancelled instead.
      </p>
    </Modal>
  )
}

function TaskDrawer({ task, onClose }: { task: Task; onClose: () => void }) {
  const me = useCurrentUser()
  // Whoever may assign work (the heads, unless Settings says otherwise) also approves it.
  const head = can(me, 'assign_tasks')
  const mine = task.assigneeId === me.id
  const canWork = (mine || head) && isRunning(task) && task.status !== 'in_review'
  const updateTask = useStore((s) => s.updateTask)
  const addTaskRemark = useStore((s) => s.addTaskRemark)
  const moveTask = useMoveTask()
  const { emp, client } = useLookup()
  const [text, setText] = useState('')
  const [reassigning, setReassigning] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const c = client(task.clientId)

  const remark = (fallback?: string) => {
    const body = text.trim() || fallback
    if (body) addTaskRemark(task.id, body)
    setText('')
  }
  const setProgress = (progress: number) =>
    updateTask(task.id, { progress, status: task.status === 'to_begin' && progress > 0 ? 'in_progress' : task.status })

  const submit = () => {
    remark('Submitted for approval.')
    updateTask(task.id, { status: 'in_review', progress: 100 })
  }
  const approve = () => {
    remark('Approved.')
    updateTask(task.id, { status: 'completed', progress: 100 })
  }
  const sendBack = () => {
    remark('Sent back for changes.')
    updateTask(task.id, { status: 'in_progress', progress: Math.min(task.progress, 80) })
  }
  const complete = () => {
    remark()
    updateTask(task.id, { status: 'completed', progress: 100 })
  }
  // The same moves the board allows by dragging; a remark typed below goes with the change.
  const statuses = options(TASK_STATUS).filter((o) => o.value === task.status || canMove(task, o.value, { head, mine }))
  const move = (to: TaskStatus) => {
    moveTask(task, to, text)
    setText('')
  }
  const reopen = () => move('in_progress')
  // Back to where it was: work not started yet goes back to "To begin".
  const resume = () => move(task.progress > 0 ? 'in_progress' : 'to_begin')

  return (
    <Drawer onClose={onClose} label={task.title}>
      <header className="border-b border-ink-100 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={DEPARTMENTS[task.department].tone}>{DEPARTMENTS[task.department].label}</Badge>
              <RecurringTag every={task.recurring} />
            </div>
            <h2 className="mt-2 text-lg leading-snug font-extrabold text-ink-900">{task.title}</h2>
            {c ? (
              <Link to={`/clients/${c.id}`} className="mt-0.5 inline-block text-[13px] font-semibold text-brand-700 hover:underline">
                {c.name}
              </Link>
            ) : (
              <p className="mt-0.5 text-[13px] text-ink-500">Internal task</p>
            )}
          </div>
          <div className="-mr-2 flex shrink-0">
            {head && (
              <>
                <IconButton label="Edit task" onClick={() => setEditing(true)}>
                  <Pencil size={16} />
                </IconButton>
                <IconButton label="Delete task" onClick={() => setDeleting(true)} className="hover:text-rose-600">
                  <Trash2 size={16} />
                </IconButton>
              </>
            )}
            <IconButton label="Close" onClick={onClose}>
              <X size={18} />
            </IconButton>
          </div>
        </div>
      </header>

      <div className="scroll-thin flex-1 overflow-y-auto">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 px-5 py-4 text-sm">
          <div>
            <dt className="mb-1 text-xs text-ink-500">Status</dt>
            <dd className="flex h-8 items-center">
              <StatusSelect label="Status" value={task.status} options={statuses} onChange={move} disabled={statuses.length < 2} />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-ink-500">Priority</dt>
            <dd className="flex h-8 items-center">
              <StatusSelect label="Priority" value={task.priority} options={options(PRIORITIES)} onChange={(priority) => updateTask(task.id, { priority })} disabled={!head} />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-ink-500">Assigned to</dt>
            <dd className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
              <Person emp={emp(task.assigneeId)} />
              {emp(task.assigneeId)?.active === false && <Badge>Inactive</Badge>}
              {head && isOpen(task) && (
                <Button size="sm" variant="ghost" icon={<ArrowRightLeft size={14} />} onClick={() => setReassigning(true)} className="-ml-1 text-brand-700">
                  Reassign
                </Button>
              )}
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-ink-500">Assigned by</dt>
            <dd className="flex h-8 items-center">
              <Person emp={emp(task.assignedById)} />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-ink-500">Due</dt>
            <dd>
              {head && isOpen(task) ? (
                <Input type="date" value={task.dueDate} onChange={(e) => e.target.value && updateTask(task.id, { dueDate: e.target.value })} small aria-label="Due date" />
              ) : (
                <Due date={task.dueDate} done={!isRunning(task)} />
              )}
            </dd>
          </div>
        </dl>

        <section className="mx-5 rounded-xl bg-ink-50 p-4 ring-1 ring-ink-200/70">
          <div className="flex items-baseline justify-between">
            <h3 className="text-[13px] font-bold text-ink-900">Progress</h3>
            <span className="tnum text-xl font-extrabold text-ink-900">{task.progress}%</span>
          </div>
          {canWork ? (
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={task.progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              aria-label="Progress"
              className="mt-2 w-full accent-brand-600"
            />
          ) : (
            <Progress value={task.progress} tone={progressTone(task)} thick className="mt-3" />
          )}
          <p className="mt-2 text-xs text-ink-500">
            {task.status === 'completed'
              ? 'Approved and closed.'
              : task.status === 'cancelled'
                ? 'Cancelled. It stays here as a record.'
                : task.status === 'on_hold'
                  ? 'On hold, so it is not counted as due or late. Resume it to update progress.'
                  : task.status === 'in_review'
                    ? head
                      ? 'Submitted as done. Approve it, or send it back with feedback.'
                      : `Waiting for ${emp(task.assignedById)?.name ?? 'a head'} to approve.`
                    : mine
                      ? 'Drag to update, then add a remark so your head can see where it stands.'
                      : `${emp(task.assigneeId)?.name ?? 'The assignee'} updates this as the work moves.`}
          </p>
        </section>

        {task.description && (
          <section className="px-5 pt-4">
            <h3 className="mb-1 text-[13px] font-bold text-ink-900">Notes</h3>
            <p className="text-sm text-ink-700">{task.description}</p>
          </section>
        )}

        <section className="px-5 py-4">
          <h3 className="mb-3 text-[13px] font-bold text-ink-900">Remarks & feedback</h3>
          {task.remarks.length === 0 && <p className="text-[13px] text-ink-500">No remarks yet.</p>}
          <ol className="space-y-4">
            {task.remarks.map((r) => {
              const by = emp(r.by)
              return (
                <li key={r.id} className="flex gap-3">
                  <Avatar name={by?.name ?? '?'} hue={by?.hue} photo={by?.photo} size={26} />
                  <div className="min-w-0">
                    <p className="text-xs text-ink-500">
                      <span className="font-semibold text-ink-800">{by?.name}</span> · {fmtDate(r.at)}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-700">{r.text}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      </div>

      <footer className="space-y-3 border-t border-ink-100 p-4">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={head && task.status === 'in_review' ? 'Feedback for the assignee (optional)…' : 'Add a remark…'}
          rows={2}
          aria-label="Remark"
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={() => remark()} disabled={!text.trim()} icon={<Send size={15} />} className="mr-auto">
            Add remark
          </Button>
          {task.status === 'in_review' && head && (
            <>
              <Button icon={<Undo2 size={15} />} onClick={sendBack}>
                Send back
              </Button>
              <Button variant="primary" icon={<CheckCircle2 size={15} />} onClick={approve}>
                Approve
              </Button>
            </>
          )}
          {task.status === 'on_hold' && (mine || head) && (
            <Button variant="primary" icon={<Play size={15} />} onClick={resume}>
              Resume
            </Button>
          )}
          {canWork && (
            <Button icon={<Pause size={15} />} onClick={() => move('on_hold')}>
              Put on hold
            </Button>
          )}
          {canWork &&
            mine &&
            (head ? (
              <Button variant="primary" icon={<CheckCircle2 size={15} />} onClick={complete}>
                Mark completed
              </Button>
            ) : (
              <Button variant="primary" icon={<Send size={15} />} onClick={submit}>
                Submit for approval
              </Button>
            ))}
          {!isOpen(task) && head && (
            <Button icon={<RotateCcw size={15} />} onClick={reopen}>
              Reopen
            </Button>
          )}
        </div>
      </footer>
      {reassigning && <ReassignForm tasks={[task]} onClose={() => setReassigning(false)} />}
      {deleting && <DeleteTask task={task} onClose={() => setDeleting(false)} onDeleted={onClose} />}
      {editing && <TaskForm task={task} onClose={() => setEditing(false)} />}
    </Drawer>
  )
}

type StatusTab = 'all' | 'open' | TaskStatus

const inTab = (t: Task, s: StatusTab) => (s === 'all' ? true : s === 'open' ? isOpen(t) : t.status === s)

export default function Tasks() {
  const me = useCurrentUser()
  const head = can(me, 'assign_tasks')
  const tasks = useVisibleTasks()
  const employees = useStore((s) => s.employees)
  const clients = useStore((s) => s.clients)
  const { emp } = useLookup()
  const clientName = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients])
  const nameOf = (t: Task) => (t.clientId && clientName.get(t.clientId)) || 'Internal'
  const [params, setParams] = useSearchParams()
  const preset = params.get('assignee') ?? ''
  // A head starts on their own tasks. Links that count or filter the whole team (dashboard tiles, a person's tasks) open on everyone, so the numbers match.
  const [mineOnly, setMineOnly] = useState<'mine' | 'all'>(() =>
    ['who', 'status', 'due', 'assignee', 'reassign'].some((k) => params.has(k)) && params.get('who') !== 'mine' ? 'all' : 'mine',
  )
  // The dashboard links here with `?status=` (a status tab) and `?due=today` or `?due=late` (the week and month spans work too).
  const [tab, setTab] = useState<StatusTab>(() => (['all', 'open', ...TASK_STATUS_ORDER] as StatusTab[]).find((s) => s === params.get('status')) ?? 'open')
  const [due, setDue] = useState<DueFilter>(() => readDueFilter(params.get('due')))
  const [range, setRange] = useState<DateRange>({ from: '', to: '' })
  const [dept, setDept] = useState<Department | ''>('')
  const [assignee, setAssignee] = useState(preset)
  const [q, setQ] = useState('')
  // The board unless a link asks for one status, which only the list can show.
  const [view, setView] = useState<'list' | 'board'>(() => (params.get('status') ? 'list' : 'board'))

  const open = tasks.find((t) => t.id === params.get('open'))
  // One person's open tasks, to hand on together: when someone is away or has left.
  const theirs = useMemo(() => (head && assignee ? tasks.filter((t) => t.assigneeId === assignee && isOpen(t)) : []), [tasks, head, assignee])
  const [bulk, setBulk] = useState(() => params.get('reassign') === '1')

  const base = useMemo(() => {
    const term = q.trim().toLowerCase()
    return tasks.filter(
      (t) =>
        (mineOnly === 'all' || t.assigneeId === me.id) &&
        (!dept || t.department === dept) &&
        (!assignee || t.assigneeId === assignee) &&
        dueMatches(t, due, range) &&
        (!term || t.title.toLowerCase().includes(term) || !!(t.clientId && clientName.get(t.clientId)?.toLowerCase().includes(term))),
    )
  }, [tasks, clientName, mineOnly, me.id, dept, assignee, q, due, range])

  const count = (s: StatusTab) => base.filter((t) => inTab(t, s)).length

  // Dragging a card between board columns. The card is kept here because a column can't read the drag's data until the drop.
  const moveTask = useMoveTask()
  const [dragged, setDragged] = useState<Task | null>(null)
  const [over, setOver] = useState<TaskStatus | null>(null)
  const who = (t: Task) => ({ head, mine: t.assigneeId === me.id })
  const takes = (s: TaskStatus) => !!dragged && canMove(dragged, s, who(dragged))
  const dragOver = (e: DragEvent, s: TaskStatus) => {
    if (!takes(s)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setOver(s)
  }
  const drop = (e: DragEvent, s: TaskStatus) => {
    e.preventDefault()
    // Read the task afresh: it may have changed on another device while it was being dragged.
    const t = dragged && tasks.find((x) => x.id === dragged.id)
    if (t && canMove(t, s, who(t))) moveTask(t, s)
    setDragged(null)
    setOver(null)
  }
  const rows = useMemo(
    () =>
      base
        .filter((t) => inTab(t, tab))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority)),
    [base, tab],
  )

  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle={head ? 'Assign work, follow progress and approve what is submitted.' : 'Only the work assigned to you. Update progress and submit when done.'}
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              items={[
                { value: 'list', label: 'List' },
                { value: 'board', label: 'Board' },
              ]}
            />
            {head && (
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setParams({ new: '1' })}>
                Assign task
              </Button>
            )}
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {head && (
          <Segmented
            value={mineOnly}
            onChange={setMineOnly}
            items={[
              { value: 'all', label: 'Everyone' },
              { value: 'mine', label: 'My tasks' },
            ]}
          />
        )}
        {view === 'list' && (
          <Segmented
            value={tab}
            onChange={setTab}
            items={[
              { value: 'all', label: 'All', count: count('all') },
              { value: 'open', label: 'All open', count: count('open') },
              ...TASK_STATUS_ORDER.map((s) => ({ value: s as StatusTab, label: TASK_STATUS[s].label, count: count(s) })),
            ]}
          />
        )}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-3">
          <div className="relative min-w-52 flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Task or client…"
              aria-label="Filter tasks"
              className="h-9 w-full rounded-lg bg-white pr-3 pl-9 text-sm ring-1 ring-ink-200 ring-inset placeholder:text-ink-400 focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </div>
          <Select value={dept} onChange={(e) => setDept(e.target.value as Department | '')} fit aria-label="Work head" className="max-sm:min-w-0 max-sm:flex-1 max-sm:basis-[40%]">
            <option value="">All work heads</option>
            {options(DEPARTMENTS).map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
          {head && mineOnly === 'all' && (
            <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} fit aria-label="Assignee" className="max-sm:min-w-0 max-sm:flex-1 max-sm:basis-[40%]">
              <option value="">Anyone</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.active ? '' : ' (inactive)'}
                </option>
              ))}
            </Select>
          )}
          <Select value={due} onChange={(e) => setDue(e.target.value as DueFilter)} fit aria-label="Due date" className="max-sm:min-w-0 max-sm:flex-1 max-sm:basis-[40%]">
            <option value="">Due any day</option>
            <optgroup label="Still to do">
              <option value="late">Overdue</option>
              <option value="today">Due today</option>
            </optgroup>
            <optgroup label="Due in">
              {DUE_SPANS.map((x) => (
                <option key={x} value={x}>
                  {spanLabel(x)}
                </option>
              ))}
              <option value="custom">Custom dates…</option>
            </optgroup>
          </Select>
          {due && (
            <IconButton
              label="Show tasks due any day"
              onClick={() => {
                setDue('')
                setRange({ from: '', to: '' })
              }}
            >
              <X size={16} />
            </IconButton>
          )}
          {due === 'custom' && (
            <div className="flex items-center gap-2 max-sm:w-full max-sm:gap-1.5">
              <Input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} aria-label="Due from" className="max-sm:min-w-0 max-sm:flex-1 max-sm:px-2" />
              <span className="text-[13px] text-ink-500">to</span>
              <Input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} aria-label="Due to" className="max-sm:min-w-0 max-sm:flex-1 max-sm:px-2" />
            </div>
          )}
          {head && mineOnly === 'all' && theirs.length > 0 && (
            <Button icon={<ArrowRightLeft size={15} />} onClick={() => setBulk(true)} className="max-sm:basis-full">
              Reassign {theirs.length} open
            </Button>
          )}
        </div>

        {view === 'list' ? (
          rows.length === 0 ? (
            <Empty icon={<ListTodo size={20} />} title="No tasks here" hint={head ? 'Nothing matches these filters.' : 'Nothing is assigned to you in this view.'} />
          ) : (
            <div className="@container overflow-x-auto">
              <table className="stack w-full min-w-[880px] text-sm">
                <thead className="border-b border-ink-100 bg-ink-50/60">
                  <tr>
                    <Th>Task</Th>
                    <Th>Work head</Th>
                    <Th>Assigned to</Th>
                    <Th>Due</Th>
                    <Th>Progress</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {rows.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setParams({ open: t.id })}
                      onKeyDown={(e) => e.key === 'Enter' && setParams({ open: t.id })}
                      tabIndex={0}
                      className="cursor-pointer hover:bg-brand-50/40 focus-visible:bg-brand-50/60"
                    >
                      <Td>
                        <div className="flex items-center gap-3">
                          <span className={cn('h-9 w-1 shrink-0 rounded-full', TONE_BAR[PRIORITIES[t.priority].tone])} title={`${PRIORITIES[t.priority].label} priority`} />
                          <div className="min-w-0">
                            <p className="max-w-[360px] truncate font-semibold text-ink-900">{t.title}</p>
                            <p className="flex items-center gap-2 text-xs text-ink-500">
                              <span className="max-w-[240px] truncate">{nameOf(t)}</span>
                              <RecurringTag every={t.recurring} />
                            </p>
                          </div>
                        </div>
                      </Td>
                      <Td label="Work head">
                        <Badge tone={DEPARTMENTS[t.department].tone}>{DEPARTMENTS[t.department].label}</Badge>
                      </Td>
                      <Td label="Assigned to">
                        <Person emp={emp(t.assigneeId)} />
                      </Td>
                      <Td label="Due" className="text-[13px]">
                        <Due date={t.dueDate} done={!isRunning(t)} />
                      </Td>
                      <Td label="Progress">
                        <div className="flex w-32 max-w-full items-center gap-2">
                          <Progress value={t.progress} tone={progressTone(t)} className="flex-1" />
                          <span className="tnum w-9 text-right text-xs font-semibold text-ink-600">{t.progress}%</span>
                        </div>
                      </Td>
                      <Td label="Status">
                        <Badge tone={TASK_STATUS[t.status].tone} dot>
                          {TASK_STATUS[t.status].label}
                        </Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          // On a wide screen four columns fit with the edge of On hold showing (5rem, enough for its name), so it is clear the board scrolls.
          <div className="scroll-thin flex gap-3 overflow-x-auto p-3">
            {TASK_STATUS_ORDER.map((s) => {
              const col = base.filter((t) => t.status === s).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
              return (
                <section
                  key={s}
                  onDragOver={(e) => dragOver(e, s)}
                  onDragLeave={() => setOver((o) => (o === s ? null : o))}
                  onDrop={(e) => drop(e, s)}
                  className={cn(
                    'flex w-[280px] shrink-0 flex-col rounded-xl bg-ink-100/60 p-2 transition-colors xl:w-[calc((100%-8rem)/4)]',
                    over === s && takes(s) && 'bg-brand-50 ring-2 ring-brand-300',
                    dragged && dragged.status !== s && !takes(s) && 'opacity-50',
                  )}
                >
                  <header className="flex items-center gap-2 px-2 pt-1 pb-2.5">
                    <span className={cn('size-2 rounded-full', TONE_BAR[TASK_STATUS[s].tone])} />
                    <h2 className="text-[13px] font-bold text-ink-800">{TASK_STATUS[s].label}</h2>
                    <span className="tnum text-[13px] font-semibold text-ink-400">{col.length}</span>
                  </header>
                  <div className="flex min-h-20 flex-col gap-2">
                    {col.map((t) => {
                      const a = emp(t.assigneeId)
                      const movable = TASK_STATUS_ORDER.some((to) => canMove(t, to, who(t)))
                      return (
                        // Not a <button>: Firefox won't start a drag from one.
                        <article
                          key={t.id}
                          role="button"
                          tabIndex={0}
                          draggable={movable}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', t.title)
                            e.dataTransfer.effectAllowed = 'move'
                            setDragged(t)
                          }}
                          onDragEnd={() => {
                            setDragged(null)
                            setOver(null)
                          }}
                          onClick={() => setParams({ open: t.id })}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter' && e.key !== ' ') return
                            e.preventDefault()
                            setParams({ open: t.id })
                          }}
                          className={cn(
                            'cursor-pointer rounded-lg bg-white p-3 text-left shadow-card ring-1 ring-ink-200/80 transition-shadow hover:shadow-pop hover:ring-brand-300 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none',
                            dragged?.id === t.id && 'opacity-50',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone={PRIORITIES[t.priority].tone}>{PRIORITIES[t.priority].label}</Badge>
                            <span className="text-xs">
                              <Due date={t.dueDate} done={!isRunning(t)} compact />
                            </span>
                          </div>
                          <p className="mt-2 line-clamp-2 leading-snug font-semibold text-ink-900">{t.title}</p>
                          <p className="mt-0.5 truncate text-xs text-ink-500">{nameOf(t)}</p>
                          <div className="mt-2.5 flex items-center gap-2">
                            <Progress value={t.progress} tone={progressTone(t)} className="flex-1" />
                            <span className="tnum text-xs font-semibold text-ink-500">{t.progress}%</span>
                            {a && <Avatar name={a.name} hue={a.hue} photo={a?.photo} size={22} />}
                          </div>
                        </article>
                      )
                    })}
                    {col.length === 0 && <p className="px-2 py-5 text-center text-xs text-ink-400">{takes(s) ? 'Drop it here' : 'Nothing here'}</p>}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </Card>

      {open && <TaskDrawer key={open.id} task={open} onClose={() => setParams({})} />}
      {bulk && theirs.length > 0 && (
        <ReassignForm
          tasks={theirs}
          onClose={() => {
            setBulk(false)
            if (params.has('reassign')) setParams({})
          }}
        />
      )}
      {params.get('new') && head && <TaskForm onClose={() => setParams({})} />}
    </>
  )
}
