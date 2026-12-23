import {
  AlarmClock,
  Bell,
  BellOff,
  BellRing,
  Building2,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronsUpDown,
  ClipboardList,
  Clock,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Download,
  FileCheck2,
  Landmark,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  Share,
  Stamp,
  Sun,
  Target,
  UserPlus,
  UserRound,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { startDemoLog } from '../lib/changeLog'
import { statutoryDeadlines } from '../lib/deadlines'
import { chime, setSoundOn, soundOn } from '../lib/alarms'
import { dscsDue, looksAfterDscs } from '../lib/dsc'
import { addDays, cn, daysUntil, fmtDate, fmtTime, relDue, todayISO } from '../lib/format'
import { isOpen, isRunning } from '../lib/taskStatus'
import { install, installsFromShareMenu, useInstall } from '../lib/install'
import { allowHelp, disablePush, enablePush, testPush, usePushInApp, usePushState } from '../lib/push'
import { setTheme, useTheme, type ThemePick } from '../lib/theme'
import { useDismiss } from '../lib/useDismiss'
import { DEPARTMENTS, ROLES } from '../lib/meta'
import { LIVE } from '../lib/supabase'
import { dismissSyncError, useSyncStatus } from '../lib/sync'
import { useTrackerRows } from '../lib/useTrackerRows'
import { birthdayOf, can, consultationPeople, useCan, useMyConsultations, useCurrentUser, useDeadlineMoves, useDueReminders, useLookup, useStore, useVisibleTasks } from '../store'
import { useAccount } from '../lib/account'
import Alarms from './Alarms'
import { Avatar, Badge, Button, IconButton, Switch } from './ui'

/**
 * The sidebar has three shapes: a slide-in drawer below `lg`, a narrow rail of icons from `lg` to `xl`
 * so the tables keep their width on small laptops, and the full labelled sidebar from `xl` up, which the
 * user can collapse to the rail for more room. The `rail:` variant (see index.css) covers both rail cases;
 * `RAIL_HIDE` marks what the rail drops.
 */
const RAIL_HIDE = 'rail:hidden'
const NAV_KEY = 'fsg-nav-collapsed'

function NavItem({ to, icon, label, count, onNavigate }: { to: string; icon: ReactNode; label: string; count?: number; onNavigate: () => void }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onNavigate}
      title={label}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-semibold transition-colors rail:justify-center rail:px-0',
          isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute top-2 bottom-2 -left-3 w-[3px] rounded-r bg-brand-500 rail:-left-2" />}
          <span className={cn('relative', isActive ? 'text-brand-600' : 'text-ink-400 group-hover:text-ink-600')}>
            {icon}
            {/* On the rail the count becomes a dot on the icon. */}
            {!!count && <span className="absolute -top-1 -right-1 hidden size-2 rounded-full bg-brand-500 ring-2 ring-white rail:block" />}
          </span>
          <span className={cn('flex-1 truncate', RAIL_HIDE)}>{label}</span>
          {!!count && (
            <span className={cn('tnum rounded-md px-1.5 text-[11px] font-bold', RAIL_HIDE, isActive ? 'bg-brand-100 text-brand-700' : 'bg-ink-100 text-ink-500')}>
              {count}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

/** A group heading in the sidebar; on the rail it shrinks to a divider. */
function NavHeading({ children }: { children: ReactNode }) {
  return (
    <p className="px-2.5 pt-5 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400 uppercase rail:mx-1.5 rail:mt-3 rail:mb-2 rail:h-px rail:overflow-hidden rail:bg-ink-200 rail:p-0">
      {children}
    </p>
  )
}

/** "Install app" where the browser offers it (Chrome, Edge); on an iPhone or iPad, where to find Add to Home Screen. */
function InstallItem({ onDone }: { onDone: () => void }) {
  const canPrompt = useInstall((s) => s.canPrompt)
  const [steps, setSteps] = useState(false)
  if (!canPrompt && !installsFromShareMenu()) return null
  if (steps)
    return (
      <p className="border-t border-ink-100 px-3 py-2.5 text-xs leading-relaxed text-ink-600">
        Open the Share menu <Share size={12} className="inline align-[-1px]" /> (it may be under ···), then tap <strong>Add to Home Screen</strong>.
      </p>
    )
  return (
    <button
      type="button"
      onClick={() => {
        if (canPrompt) {
          install()
          onDone()
        } else setSteps(true)
      }}
      className="flex w-full items-center gap-2 border-t border-ink-100 px-3 py-2.5 text-[13px] font-semibold text-ink-600 hover:bg-ink-50"
    >
      <Download size={14} /> Install app
    </button>
  )
}

const THEMES: Array<{ value: ThemePick; label: string; icon: ReactNode }> = [
  { value: 'light', label: 'Light', icon: <Sun size={14} /> },
  { value: 'dark', label: 'Dark', icon: <Moon size={14} /> },
  { value: 'system', label: 'Auto', icon: <Monitor size={14} /> },
]

/** Light, dark, or as the device is set. Remembered on this device. */
function ThemeItem() {
  const theme = useTheme()
  return (
    <div className="border-t border-ink-100 px-3 py-2.5">
      <p className="mb-1.5 text-[13px] font-semibold text-ink-600">Theme</p>
      <div role="radiogroup" aria-label="Theme" className="flex rounded-lg bg-ink-100 p-0.5">
        {THEMES.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={theme === t.value}
            onClick={() => setTheme(t.value)}
            title={t.value === 'system' ? 'Follow the device' : `${t.label} theme`}
            className={cn(
              'flex h-7 flex-1 items-center justify-center gap-1 rounded-md px-1.5 text-xs font-semibold transition-colors',
              theme === t.value ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Whether alarms make a sound on this device, with a button to hear it. */
function AlarmSoundItem() {
  const [on, setOn] = useState(soundOn)
  return (
    <div className="flex items-center gap-2 border-t border-ink-100 px-3 py-2.5">
      {on ? <Volume2 size={14} className="text-ink-500" /> : <VolumeX size={14} className="text-ink-400" />}
      <span className="flex-1 text-[13px] font-semibold text-ink-600">Alarm sound</span>
      {on && (
        <button type="button" onClick={chime} className="h-7 rounded-md px-2 text-xs font-semibold text-brand-700 ring-1 ring-ink-200 ring-inset hover:bg-ink-50">
          Test
        </button>
      )}
      <Switch
        checked={on}
        label="Alarm sound"
        onChange={(v) => {
          setSoundOn(v)
          setOn(v)
        }}
      />
    </div>
  )
}

const TEST_SENT =
  'Sent. It should appear within a few seconds. If it does not, the device may be keeping this browser quiet: check Do Not Disturb or Focus, and that the system lets the browser show notifications (Windows: Settings → System → Notifications; Mac: System Settings → Notifications).'

/**
 * Notifications on this device. Shown only in the live app. On an iPhone or iPad they need the app on the Home Screen
 * first; elsewhere a blocked site can only be let through again from the browser's own settings.
 */
function NotificationsItem() {
  const [state, refresh] = usePushState()
  const [busy, setBusy] = useState<'' | 'on' | 'off' | 'test'>('')
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  if (state === null || state === 'unsupported') return null

  const run = async (what: 'on' | 'off' | 'test', task: () => Promise<void>, done: string) => {
    setBusy(what)
    setNote(null)
    // A request the browser holds back (a bell in the address bar instead of a box) waits silently; say where it is.
    const hint = what === 'on' ? window.setTimeout(() => setNote({ text: `Waiting for your browser. If no box appeared: ${allowHelp()}` }), 2500) : 0
    try {
      await task()
      setNote({ text: done })
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : String(e), bad: true })
    } finally {
      window.clearTimeout(hint)
      setBusy('')
      refresh()
    }
  }

  const small = 'rounded-md px-2 py-1 text-xs font-semibold text-ink-600 hover:bg-ink-100 disabled:opacity-60'
  return (
    <div className="border-t border-ink-100 px-3 py-2.5">
      <div className="flex items-center gap-2">
        {state === 'on' ? <BellRing size={14} className="text-brand-600" /> : state === 'off' ? <Bell size={14} className="text-ink-500" /> : <BellOff size={14} className="text-ink-400" />}
        <p className="flex-1 text-[13px] font-semibold text-ink-600">Notifications</p>
        {state === 'off' && (
          <button
            type="button"
            disabled={busy !== ''}
            onClick={() => void run('on', enablePush, 'On for this device.')}
            className="rounded-md bg-brand-600 px-2 py-1 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {busy === 'on' ? 'Turning on…' : 'Turn on'}
          </button>
        )}
        {state === 'blocked' && (
          <button type="button" onClick={refresh} className={small}>
            Check again
          </button>
        )}
        {state === 'on' && (
          <>
            <button type="button" disabled={busy !== ''} onClick={() => void run('test', testPush, TEST_SENT)} className={small}>
              {busy === 'test' ? 'Sending…' : 'Test'}
            </button>
            <button type="button" disabled={busy !== ''} onClick={() => void run('off', disablePush, 'Off for this device.')} className={small}>
              {busy === 'off' ? '…' : 'Turn off'}
            </button>
          </>
        )}
      </div>
      {state === 'install-first' && (
        <p className="mt-1 text-xs leading-relaxed text-ink-500">
          On iPhone and iPad, add the app to your Home Screen first (Share <Share size={11} className="inline align-[-1px]" /> → Add to Home Screen), then open it from there.
        </p>
      )}
      {state === 'blocked' && !note && <p className="mt-1 text-xs leading-relaxed text-ink-500">Blocked for this site. {allowHelp()} Then press Check again.</p>}
      {state === 'off' && !note && <p className="mt-1 text-xs leading-relaxed text-ink-500">Tasks given to you, reviews, remarks, and a 9 AM summary of what's due.</p>}
      {note && <p className={cn('mt-1 text-xs leading-relaxed', note.bad ? 'text-rose-600' : 'text-ink-500')}>{note.text}</p>}
    </div>
  )
}

/** Live: who is signed in, their profile and signing out. */
function AccountMenu({ onClose }: { onClose: () => void }) {
  const me = useCurrentUser()
  const account = useAccount()
  const navigate = useNavigate()
  const item = 'flex w-full items-center gap-2 px-3 py-2.5 text-[13px] font-semibold text-ink-600 hover:bg-ink-50'
  return (
    <>
      <div className="px-3 pt-3 pb-2.5">
        <p className="text-[11px] font-bold tracking-wider text-ink-400 uppercase">Signed in as</p>
        <p className="mt-0.5 truncate text-[13px] font-semibold text-ink-800">{account?.login}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          navigate(`/team/${me.id}`)
          onClose()
        }}
        className={cn(item, 'border-t border-ink-100')}
      >
        <UserRound size={14} /> My profile
      </button>
      <ThemeItem />
      <NotificationsItem />
      <AlarmSoundItem />
      <InstallItem onDone={onClose} />
      <button
        type="button"
        onClick={() => {
          onClose()
          account?.signOut()
        }}
        className={cn(item, 'border-t border-ink-100')}
      >
        <LogOut size={14} /> Sign out
      </button>
    </>
  )
}

function UserSwitcher() {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const me = useCurrentUser()
  const employees = useStore((s) => s.employees)
  const setCurrentUser = useStore((s) => s.setCurrentUser)
  const resetDemo = useStore((s) => s.resetDemo)

  return (
    <div ref={ref} className="relative">
      {open && LIVE && (
        <div className="absolute right-0 bottom-full left-0 z-30 mb-2 animate-pop-in overflow-hidden rounded-xl bg-white shadow-pop ring-1 ring-ink-200 rail:right-auto rail:w-56">
          <AccountMenu onClose={() => setOpen(false)} />
        </div>
      )}
      {open && !LIVE && (
        <div className="absolute right-0 bottom-full left-0 z-30 mb-2 animate-pop-in overflow-hidden rounded-xl bg-white shadow-pop ring-1 ring-ink-200 rail:right-auto rail:w-56">
          <p className="px-3 pt-3 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400 uppercase">View the demo as</p>
          <ul className="scroll-thin max-h-72 overflow-y-auto px-1.5 pb-1.5">
            {employees.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentUser(e.id)
                    setOpen(false)
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-ink-50"
                >
                  <Avatar name={e.name} hue={e.hue} photo={e?.photo} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink-800">{e.name}</span>
                    <span className="block truncate text-xs text-ink-500">{e.title}</span>
                  </span>
                  {e.id === me.id && <Check size={16} className="text-brand-600" />}
                </button>
              </li>
            ))}
          </ul>
          <ThemeItem />
          <AlarmSoundItem />
          <InstallItem onDone={() => setOpen(false)} />
          <button
            type="button"
            onClick={() => {
              resetDemo()
              setOpen(false)
            }}
            className="flex w-full items-center gap-2 border-t border-ink-100 px-3 py-2.5 text-[13px] font-semibold text-ink-600 hover:bg-ink-50"
          >
            <RotateCcw size={14} /> Reset sample data
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={LIVE ? `${me.name} · account` : `${me.name} · switch person`}
        className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left ring-1 ring-ink-200 transition-colors hover:bg-ink-50 rail:justify-center rail:p-1 rail:ring-0"
      >
        <Avatar name={me.name} hue={me.hue} photo={me?.photo} size={34} />
        <span className={cn('min-w-0 flex-1', RAIL_HIDE)}>
          <span className="block truncate text-[13px] font-bold text-ink-900">{me.name}</span>
          <span className="block truncate text-xs text-ink-500">{me.title}</span>
        </span>
        <ChevronsUpDown size={15} className={cn('text-ink-400', RAIL_HIDE)} />
      </button>
    </div>
  )
}

function GlobalSearch() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const navigate = useNavigate()
  const clients = useStore((s) => s.clients)
  const leads = useStore((s) => s.leads)
  const employees = useStore((s) => s.employees)
  const tasks = useVisibleTasks()

  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (term.length < 2) return []
    const hit = (s?: string) => !!s && s.toLowerCase().includes(term)
    return [
      ...employees
        .filter((e) => hit(e.name))
        .slice(0, 3)
        .map((e) => ({ key: e.id, kind: 'Team', title: e.name, sub: e.title, to: `/team/${e.id}` })),
      ...clients
        .filter((c) => hit(c.name) || hit(c.code) || hit(c.phone) || hit(c.whatsapp) || hit(c.gstin) || hit(c.place))
        .slice(0, 5)
        .map((c) => ({ key: c.id, kind: 'Client', title: c.name, sub: `${c.code} · ${c.place}`, to: `/clients/${c.id}` })),
      ...leads
        .filter((l) => hit(l.name) || hit(l.contact) || hit(l.phone))
        .slice(0, 3)
        .map((l) => ({ key: l.id, kind: 'Lead', title: l.name, sub: `${l.contact} · ${l.place}`, to: `/leads?open=${l.id}` })),
      ...tasks
        .filter((t) => hit(t.title))
        .slice(0, 4)
        .map((t) => ({ key: t.id, kind: 'Task', title: t.title, sub: `Due ${fmtDate(t.dueDate)}`, to: `/tasks?open=${t.id}` })),
    ]
  }, [q, clients, leads, employees, tasks])

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search clients, leads, tasks, team…"
        aria-label="Search"
        className="h-9 w-full rounded-lg bg-ink-100/70 pr-3 pl-9 text-sm text-ink-800 placeholder:text-ink-400 focus:bg-white focus:ring-2 focus:ring-brand-500 focus:outline-none"
      />
      {open && q.trim().length >= 2 && (
        <div className="absolute top-full right-0 left-0 z-40 mt-2 animate-pop-in overflow-hidden rounded-xl bg-white shadow-pop ring-1 ring-ink-200">
          {results.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-ink-500">Nothing matches “{q.trim()}”.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto p-1.5">
              {results.map((r) => (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={() => {
                      navigate(r.to)
                      setOpen(false)
                      setQ('')
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-ink-50"
                  >
                    <span className="w-11 shrink-0 text-[11px] font-bold tracking-wide text-ink-400 uppercase">{r.kind}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-ink-800">{r.title}</span>
                      <span className="block truncate text-xs text-ink-500">{r.sub}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function Reminders() {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const navigate = useNavigate()
  const me = useCurrentUser()
  const tasks = useStore((s) => s.tasks)
  const leads = useStore((s) => s.leads)
  const clients = useStore((s) => s.clients)
  const employees = useStore((s) => s.employees)
  const consultations = useStore((s) => s.consultations)
  const toggleReminderDone = useStore((s) => s.toggleReminderDone)
  const due = useDueReminders()
  const moves = useDeadlineMoves()
  const { client } = useLookup()

  const items = useMemo(() => {
    const today = todayISO()
    const head = can(me, 'assign_tasks')
    const out: Array<{ key: string; title: string; sub: string; when: string; urgent: boolean; to: string; done?: () => void }> = []

    // Reminders people added themselves, from the moment their notice period starts.
    for (const o of due) {
      const r = o.reminder
      out.push({
        key: `m-${r.id}-${o.date}`,
        title: r.title,
        sub: ['Reminder', relDue(o.date) + (r.time ? `, ${fmtTime(r.time)}` : ''), client(r.clientId)?.name].filter(Boolean).join(' · '),
        when: r.time ? `${o.date} ${r.time}` : o.date,
        urgent: o.date < today,
        to: `/calendar?date=${o.date}`,
        done: () => toggleReminderDone(r.id, o.date),
      })
    }

    // Consultations this person takes: today's and tomorrow's.
    for (const c of consultations) {
        if (c.status !== 'scheduled' || daysUntil(c.date) < 0 || daysUntil(c.date) > 1 || !consultationPeople(c, employees).includes(me.id)) continue
        out.push({
          key: c.id,
          title: `${fmtTime(c.time)} · ${c.withName}`,
          sub: `Consultation ${daysUntil(c.date) === 0 ? 'today' : 'tomorrow'} · ${c.topic}`,
          when: `${c.date} ${c.time}`,
          urgent: daysUntil(c.date) === 0,
          to: '/consultations',
        })
      }
    for (const e of employees) {
      if (!e.active || birthdayOf(e) !== today.slice(5)) continue
      out.push({
        key: `b-${e.id}`,
        title: e.id === me.id ? 'Happy birthday!' : `It's ${e.name}'s birthday today`,
        sub: e.id === me.id ? 'From everyone at FSG' : 'Wish them a happy birthday',
        when: today,
        urgent: false,
        to: '/team',
      })
    }

    for (const t of tasks) {
      if (!isRunning(t)) continue
      const mine = t.assigneeId === me.id
      if (head && t.status === 'in_review' && t.assignedById === me.id)
        out.push({ key: `a-${t.id}`, title: `Approve: ${t.title}`, sub: 'Submitted for your approval', when: today, urgent: true, to: `/tasks?open=${t.id}` })
      else if (mine && daysUntil(t.dueDate) <= 2)
        out.push({ key: t.id, title: t.title, sub: `Task · ${relDue(t.dueDate)}`, when: t.dueDate, urgent: daysUntil(t.dueDate) < 0, to: `/tasks?open=${t.id}` })
    }
    for (const l of leads) {
      if (l.ownerId === me.id && l.nextFollowUp && (l.status === 'new' || l.status === 'followup') && daysUntil(l.nextFollowUp) <= 0)
        out.push({ key: l.id, title: `Follow up with ${l.name}`, sub: `Lead · ${relDue(l.nextFollowUp)}`, when: l.nextFollowUp, urgent: daysUntil(l.nextFollowUp) < 0, to: `/leads?open=${l.id}` })
    }
    // DSCs running out, for whoever looks after them; one that ran out a while back without renewal has been let go.
    if (looksAfterDscs(me.responsibilities, head))
      for (const x of dscsDue(clients)) {
        if (x.days < -60) continue
        out.push({
          key: `dsc-${x.dsc.id}`,
          title: `DSC ${x.days < 0 ? 'expired' : 'expires'}: ${x.dsc.holder}`,
          sub: `${x.client.name} · ${x.days < 0 ? `expired ${fmtDate(x.dsc.expiry)}` : relDue(x.dsc.expiry)}`,
          when: x.dsc.expiry,
          urgent: x.days <= 7,
          to: `/clients/${x.client.id}?tab=dsc`,
        })
      }
    for (const d of statutoryDeadlines(today, addDays(today, 10), moves)) {
      const n = clients.filter(d.applies).length
      if (n === 0) continue
      out.push({
        key: d.id,
        title: `${d.title} — ${d.detail}`,
        sub: `${DEPARTMENTS[d.dept].label} · ${n} clients · ${relDue(d.internalDate ?? d.date)}`,
        when: d.internalDate ?? d.date,
        urgent: false,
        to: '/calendar',
      })
    }
    return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.when.localeCompare(b.when))
  }, [tasks, leads, clients, employees, consultations, me, due, client, toggleReminderDone, moves])

  return (
    <div ref={ref} className="relative">
      <IconButton label="Reminders" onClick={() => setOpen((o) => !o)} className="relative">
        <Bell size={18} />
        {items.length > 0 && (
          <span className="tnum absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {items.length}
          </span>
        )}
      </IconButton>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-2 w-[360px] animate-pop-in overflow-hidden rounded-xl bg-white shadow-pop ring-1 ring-ink-200 max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:mt-1 max-sm:w-auto">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <p className="font-bold text-ink-900">Reminders</p>
            <span className="text-xs text-ink-500">for {me.name}</span>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-ink-500">You're all caught up.</p>
          ) : (
            <ul className="scroll-thin max-h-96 divide-y divide-ink-100 overflow-y-auto">
              {items.map((it) => (
                <li key={it.key} className="flex items-center hover:bg-ink-50">
                  <button
                    type="button"
                    onClick={() => {
                      navigate(it.to)
                      setOpen(false)
                    }}
                    className="flex min-w-0 flex-1 items-start gap-3 px-4 py-2.5 text-left"
                  >
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', it.urgent ? 'bg-rose-500' : 'bg-brand-400')} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-ink-800">{it.title}</span>
                      <span className={cn('block truncate text-xs', it.urgent ? 'text-rose-600' : 'text-ink-500')}>{it.sub}</span>
                    </span>
                  </button>
                  {it.done && (
                    <IconButton label={`Tick off: ${it.title}`} onClick={it.done} className="mr-2 hover:text-emerald-600">
                      <Check size={16} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** Live: whether what was changed here has reached the database, and anything it turned down. */
function SaveStatus() {
  const { saving, offline, error } = useSyncStatus()
  if (!LIVE) return null
  return (
    <>
      <span
        className={cn('hidden items-center gap-1.5 text-xs font-semibold sm:inline-flex', offline ? 'text-amber-700' : 'text-ink-400')}
        title={offline ? 'No connection. Changes are kept and saved when it is back.' : saving ? 'Saving changes' : 'All changes saved'}
        role="status"
      >
        {offline ? <CloudOff size={16} /> : saving ? <CloudUpload size={16} className="animate-pulse" /> : <CloudCheck size={16} />}
        <span className="hidden lg:inline">{offline ? 'Offline, will save' : saving ? 'Saving…' : 'Saved'}</span>
      </span>
      {offline && (
        <span className="text-amber-700 sm:hidden" title="No connection. Changes are kept and saved when it is back.">
          <CloudOff size={16} />
        </span>
      )}
      {error && (
        <div
          role="alert"
          className="fixed inset-x-3 bottom-4 z-[60] mx-auto flex max-w-lg animate-pop-in items-start gap-3 rounded-xl bg-ink-900 px-4 py-3 text-[13px] text-white shadow-pop"
        >
          <p className="flex-1">{error}</p>
          <button type="button" onClick={dismissSyncError} className="shrink-0 font-semibold text-brand-200 hover:text-white">
            Dismiss
          </button>
        </div>
      )}
    </>
  )
}

function QuickAdd() {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const navigate = useNavigate()
  const can = useCan()
  const go = (to: string) => {
    navigate(to)
    setOpen(false)
  }
  const items = [
    { label: 'Client', icon: <Building2 size={16} />, to: '/clients?new=1', show: can('edit_clients') },
    { label: 'Lead', icon: <UserPlus size={16} />, to: '/leads?new=1', show: true },
    { label: 'Task', icon: <ListTodo size={16} />, to: '/tasks?new=1', show: can('assign_tasks') },
    { label: 'Reminder', icon: <AlarmClock size={16} />, to: '/calendar?remind=1', show: true },
  ].filter((i) => i.show)

  return (
    <div ref={ref} className="relative">
      <Button variant="primary" icon={<Plus size={16} />} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="hidden sm:inline">New</span>
      </Button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-2 w-44 animate-pop-in rounded-xl bg-white p-1.5 shadow-pop ring-1 ring-ink-200">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => go(it.to)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold text-ink-700 hover:bg-ink-50"
            >
              <span className="text-ink-400">{it.icon}</span>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const [navOpen, setNavOpen] = useState(false)
  // A wide screen shows the full sidebar unless the user has collapsed it; the choice is kept for next time.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(NAV_KEY) === '1')
  const toggleCollapsed = () =>
    setCollapsed((c) => {
      localStorage.setItem(NAV_KEY, c ? '0' : '1')
      return !c
    })
  const location = useLocation()
  const me = useCurrentUser()
  const allowed = useCan()
  const tasks = useVisibleTasks()
  const leads = useStore((s) => s.leads)
  const consultations = useMyConsultations()

  const openTasks = tasks.filter(isOpen).length
  const consultsToday = consultations.filter((c) => c.status === 'scheduled' && c.date === todayISO()).length
  const openLeads = leads.filter((l) => l.status === 'new' || l.status === 'followup').length
  const closeNav = () => setNavOpen(false)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])
  useTrackerRows()
  useEffect(startDemoLog, [])
  const navigate = useNavigate()
  const openFromNotification = useCallback((path: string) => navigate(path), [navigate])
  usePushInApp(LIVE ? openFromNotification : null)

  return (
    <div data-rail={collapsed ? '' : undefined} className="min-h-dvh rail:pl-16 full:pl-56">
      {navOpen && <div className="fixed inset-0 z-40 animate-fade-in bg-black/40 dark:bg-black/60 lg:hidden" onClick={closeNav} />}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-56 flex-col border-r border-ink-200 bg-white transition-transform duration-200 lg:translate-x-0 rail:w-16',
          navOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between px-4 rail:justify-center rail:px-0">
          <NavLink to="/" onClick={closeNav} className="flex items-center gap-2.5">
            <img src="/logo-mark.jpeg" alt="FSG" className="h-8 w-auto rail:h-6" />
            <span className={cn('border-l border-ink-200 pl-2.5 text-[11px] leading-tight font-bold tracking-wide text-ink-500 uppercase', RAIL_HIDE)}>
              Practice
              <br />
              Manager
            </span>
          </NavLink>
          <IconButton label="Close menu" onClick={closeNav} className="lg:hidden">
            <X size={18} />
          </IconButton>
        </div>

        <nav className="scroll-thin flex-1 space-y-0.5 overflow-y-auto px-3 py-2 rail:px-2">
          <NavItem to="/" icon={<LayoutDashboard size={17} />} label="Dashboard" onNavigate={closeNav} />
          <NavItem to="/tasks" icon={<ListTodo size={17} />} label="Tasks" count={openTasks} onNavigate={closeNav} />
          <NavItem to="/calendar" icon={<CalendarDays size={17} />} label="Calendar" onNavigate={closeNav} />
          {allowed('consultations') && (
            <NavItem to="/consultations" icon={<Clock size={17} />} label="Consultations" count={consultsToday} onNavigate={closeNav} />
          )}

          <NavHeading>Filings</NavHeading>
          <NavItem to="/filings/gst" icon={<Receipt size={17} />} label="GST" onNavigate={closeNav} />
          <NavItem to="/filings/tds" icon={<ScrollText size={17} />} label="TDS" onNavigate={closeNav} />
          <NavItem to="/filings/it" icon={<Landmark size={17} />} label="Income tax" onNavigate={closeNav} />
          <NavItem to="/filings/audit" icon={<FileCheck2 size={17} />} label="Audit" onNavigate={closeNav} />
          <NavItem to="/filings/services" icon={<Stamp size={17} />} label="One-time" onNavigate={closeNav} />

          <NavHeading>Relationships</NavHeading>
          <NavItem to="/clients" icon={<Building2 size={17} />} label="Clients" onNavigate={closeNav} />
          <NavItem to="/leads" icon={<Target size={17} />} label="Leads" count={openLeads} onNavigate={closeNav} />
          <NavItem to="/requirements" icon={<ClipboardList size={17} />} label="Requirements" onNavigate={closeNav} />

          <NavHeading>Firm</NavHeading>
          <NavItem to="/team" icon={<Users size={17} />} label="Team" onNavigate={closeNav} />
          <NavItem to="/attendance" icon={<CalendarCheck size={17} />} label="Attendance" onNavigate={closeNav} />
          {(allowed('settings') || (LIVE && allowed('manage_logins'))) && <NavItem to="/settings" icon={<Settings size={17} />} label="Settings" onNavigate={closeNav} />}
        </nav>

        <div className="p-3 rail:p-2">
          <UserSwitcher />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-ink-200 bg-white/85 px-4 backdrop-blur sm:px-6">
        <IconButton label="Open menu" onClick={() => setNavOpen(true)} className="lg:hidden">
          <Menu size={19} />
        </IconButton>
        <IconButton label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggleCollapsed} className="-ml-1.5 hidden xl:inline-flex">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </IconButton>
        <GlobalSearch />
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden md:block">
            <Badge tone={ROLES[me.role].tone}>{allowed('assign_tasks') ? 'Can assign & approve' : 'Reports progress'}</Badge>
          </span>
          <SaveStatus />
          <Reminders />
          <QuickAdd />
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <Suspense fallback={<p className="py-16 text-center text-[13px] text-ink-400">Loading…</p>}>
          <Outlet key={me.id} />
        </Suspense>
      </main>
      <Alarms key={me.id} />
    </div>
  )
}
