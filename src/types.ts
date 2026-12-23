/** The admin runs the system with the CEO: both give out logins. */
export type Role = 'admin' | 'ceo' | 'head' | 'trainee' | 'staff'

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'

export interface FamilyDetails {
  fatherName?: string
  fatherOccupation?: string
  fatherPhone?: string
  motherName?: string
  motherOccupation?: string
  siblings?: string
}

export interface Employee {
  id: string
  name: string
  title: string
  role: Role
  reportsTo?: string
  responsibilities: string[]
  phone: string
  email: string
  hue: number
  active: boolean
  joined?: string
  /** Age is worked out from this, never stored. Only the person and those allowed to see colleagues' details have it. */
  dob?: string
  /** Day and month of birth (MM-DD), which the whole team sees. Filled in by the database; see `birthdayOf`. */
  birthday?: string
  address?: string
  bloodGroup?: BloodGroup
  qualification?: string
  family?: FamilyDetails
  /** Small data-URL image, resized in the browser before saving. */
  photo?: string
  /** What this person may do. Left unset, it follows their role (see ROLE_PERMISSIONS). */
  permissions?: Permission[]
  /** What they sign in with. Given out, with a password, by the admin or the CEO in Settings → Logins. */
  username?: string
  /** Whether they can sign in at all. */
  hasLogin?: boolean
  /** Their usual hours, 'HH:MM' in 24h; each person's may differ. Arriving by `workFrom` counts as on time. */
  workFrom?: string
  workTo?: string
}

/** Things the firm can allow or withhold person by person, in Settings. */
export type Permission =
  | 'assign_tasks'
  | 'edit_clients'
  | 'view_logins'
  | 'view_fees'
  | 'consultations'
  | 'manage_attendance'
  | 'view_team'
  | 'edit_team'
  | 'settings'
  | 'manage_logins'

export type ClientCategory =
  | 'Company'
  | 'LLP'
  | 'Individual'
  | 'Proprietorship'
  | 'Partnership'
  | 'Trust'

/** The scopes the app ships with. Deadlines and trackers are worked out from these keys, so they cannot be deleted. */
export type BuiltinScope =
  | 'gst_registration'
  | 'gst_filing'
  | 'annual_return'
  | 'incorporation'
  | 'it_non_audit'
  | 'it_audit'
  | 'internal_audit'
  | 'tds'
  | 'eway'
  | 'pf'
  | 'esi'
  | 'project_report'
  | 'legal_metrology'
  | 'certification'
  | 'tan_application'
  | 'pan_application'
  | 'other'

/** A built-in key, or one made in Settings (those start with `x-`). */
export type ScopeKey = BuiltinScope | (string & {})

export type TrackerTab = 'gst' | 'tds' | 'it' | 'audit' | 'services'

export interface ScopeDef {
  key: ScopeKey
  label: string
  /** For the small chips on lists. */
  short: string
  group: string
  /** The filing tracker this scope's work is followed in, if it has one. */
  tracker?: TrackerTab
  /** Set for scopes that need a line saying what exactly is meant. */
  detailHint?: string
  builtin?: boolean
  /** Statutory dates moved from the usual one (an extension, say): deadline id -> new date. Only built-in scopes have deadlines. */
  deadlines?: Record<string, string>
}

export type ScopeDetails = Partial<Record<ScopeKey, string>>

export type Portal = 'gst' | 'eway' | 'it' | 'tds' | 'traces_deductor' | 'traces_taxpayer'

export interface Credential {
  portal: Portal
  username: string
  password: string
}

/** A digital signature certificate kept for the client, usually on a USB token. */
export interface Dsc {
  id: string
  /** Whose certificate it is: the client, or a director or partner. */
  holder: string
  /** Who to ask for the token or its password. */
  contactPerson?: string
  contactPhone?: string
  expiry: string
  /** The token's password. Kept like portal passwords: only those allowed to see passwords have it. */
  password: string
  note?: string
}

export type DocKind =
  | 'Aadhaar'
  | 'PAN'
  | 'Financial statement'
  | 'Tally backup'
  | 'Bills'
  | 'Other'

export interface ClientDoc {
  id: string
  name: string
  kind: DocKind
  /** Unset for a link. */
  sizeKb?: number
  uploadedAt: string
  /** Where the file is in storage. Unset on sample data, where only the name and size are kept. */
  path?: string
  /** A link pasted in place of an upload, such as a Google Drive folder. The file stays where it is. */
  url?: string
}

export interface Recording {
  name: string
  sizeKb?: number
  path?: string
  /** A link to where the recording is already kept, in place of an upload. */
  url?: string
}

export interface Client {
  id: string
  code: string
  name: string
  category: ClientCategory
  profession?: string
  business: string
  place: string
  phone: string
  /** Kept apart from the phone: many clients message from a different number. */
  whatsapp?: string
  email: string
  gstin?: string
  pan?: string
  tan?: string
  gstFrequency?: 'M' | 'Q'
  /** Who to speak to at a business; individuals are spoken to themselves. */
  contactPerson?: string
  /**
   * Other clients this one goes with: the same person's other businesses, each kept as a client of its own.
   * A link is mutual, and kept on both clients (see `setAssociates`).
   */
  associates?: string[]
  active: boolean
  scopes: ScopeKey[]
  /** Which certificate, what "other" means, and so on. */
  scopeDetails?: ScopeDetails
  credentials: Credential[]
  /** Digital signature certificates: none, one, or one per director or partner. */
  dscs: Dsc[]
  documents: ClientDoc[]
  /** Date the requirement list for a scope was sent to the client. */
  requirementsSent: Partial<Record<ScopeKey, string>>
  clarifications: Clarification[]
  transactions: Transaction[]
  since: string
}

export interface Clarification {
  id: string
  scope: ScopeKey | 'general'
  at: string
  by: string
  summary: string
  recording?: Recording
}

export type PaymentMode = 'Cash' | 'UPI' | 'Bank transfer' | 'Cheque'

export interface Transaction {
  id: string
  date: string
  /** A charge raises what the client owes; a payment reduces it. */
  kind: 'charge' | 'payment'
  description: string
  amount: number
  mode?: PaymentMode
}

export interface Remark {
  id: string
  by: string
  at: string
  text: string
}

export type LeadStatus = 'new' | 'followup' | 'won' | 'lost'

export interface Lead {
  id: string
  name: string
  contact: string
  phone: string
  whatsapp?: string
  place: string
  source: string
  category: ClientCategory
  scopes: ScopeKey[]
  scopeDetails?: ScopeDetails
  status: LeadStatus
  ownerId: string
  nextFollowUp?: string
  createdAt: string
  remarks: Remark[]
}

export type Department = 'gst' | 'tds' | 'it' | 'audit' | 'registration' | 'bookkeeping' | 'general'

export type Priority = 'low' | 'medium' | 'high' | 'urgent'

export type TaskStatus = 'to_begin' | 'in_progress' | 'on_hold' | 'in_review' | 'completed' | 'cancelled'

export type Recurrence = 'monthly' | 'quarterly' | 'yearly'

export interface Task {
  id: string
  title: string
  description?: string
  clientId?: string
  department: Department
  assigneeId: string
  assignedById: string
  priority: Priority
  status: TaskStatus
  progress: number
  dueDate: string
  recurring?: Recurrence
  createdAt: string
  remarks: Remark[]
}

/* ---------- Compliance trackers ---------- */

export type GstStatus = 'to_begin' | 'data_pending' | 'in_progress' | 'filed' | 'nil' | 'na'

/** What the client sent for the month. Bills go into Tally, Tally out to Excel, Excel to JSON for the offline tool. */
export type GstDataType = 'bills' | 'tally' | 'excel' | 'json' | 'nil'

export interface GstFiling {
  id: string
  clientId: string
  period: string // YYYY-MM
  dataType?: GstDataType
  /** The day the client's data for the period came in. */
  dataIn?: string
  /** The days the client was reminded to send it. */
  dataReminded?: string[]
  gstr1: GstStatus
  gstr3b: GstStatus
  assigneeId: string
  prevBalance: number
  fee: number
  received: number
  /** Ticked once the fee has come in. Anyone can tick it; only people who may see fees see the amounts. */
  feeReceived?: boolean
  remark: string
}

export type SimpleStatus = 'to_begin' | 'pending' | 'filed' | 'completed'

export type TdsPayment = 'paid' | 'due' | 'na'

export interface TdsFiling {
  id: string
  clientId: string
  fy: string
  /** Month the tax was deducted in (YYYY-MM) -> whether it has been deposited. */
  payments: Record<string, TdsPayment>
  quarters: [SimpleStatus, SimpleStatus, SimpleStatus, SimpleStatus]
  /** Month (YYYY-MM) -> the day that month's deduction details came in. */
  dataIn: Record<string, string>
  assigneeId: string
  /** Billed for the year's TDS work so far, and what has come in against it. */
  fee: number
  received: number
  /** Ticked once the fee has come in. Anyone can tick it; only people who may see fees see the amounts. */
  feeReceived?: boolean
  remark: string
}

export interface ItFiling {
  id: string
  clientId: string
  ay: string
  kind: 'non_audit' | 'audit'
  status: SimpleStatus
  dataIn?: string
  assigneeId: string
  fee: number
  received: number
  /** Ticked once the fee has come in. Anyone can tick it; only people who may see fees see the amounts. */
  feeReceived?: boolean
  remark: string
  /** Stamped when the status moves to filed or completed. */
  doneOn?: string
}

export interface AuditFiling {
  id: string
  clientId: string
  fy: string
  kind: 'Tax audit' | 'Statutory audit' | 'Internal audit' | 'Nil audit'
  status: SimpleStatus
  reconciliation: boolean
  dataIn?: string
  assigneeId: string
  dueDate: string
  fee: number
  received: number
  /** Ticked once the fee has come in. Anyone can tick it; only people who may see fees see the amounts. */
  feeReceived?: boolean
  remark: string
  doneOn?: string
}

export type ServiceKind =
  | 'GST registration'
  | 'MSME registration'
  | 'LLP incorporation'
  | 'Company incorporation'
  | 'Partnership formation'
  | 'Trademark'
  | 'FSSAI'
  | 'DSC'
  | 'Legal metrology'
  | 'Certification'
  | 'TAN application'
  | 'PAN application'
  | 'Other'

export interface ServiceJob {
  id: string
  party: string
  clientId?: string
  kind: ServiceKind
  /** Which certificate, what "other" means, and so on. */
  details?: string
  status: SimpleStatus
  committedDate: string
  dataIn?: string
  assigneeId: string
  fee: number
  received: number
  /** Ticked once the fee has come in. Anyone can tick it; only people who may see fees see the amounts. */
  feeReceived?: boolean
  remark: string
  doneOn?: string
}

/* ---------- Consultations & attendance ---------- */

export type ConsultMode = 'In person' | 'Phone' | 'Video'

export interface Consultation {
  id: string
  withName: string
  clientId?: string
  date: string
  time: string // HH:MM, 24h
  durationMin: number
  topic: string
  mode: ConsultMode
  status: 'scheduled' | 'done' | 'cancelled'
  notes: string
  /** Earlier slots, oldest first, each with the day it was moved and why. */
  postponed?: Postponement[]
  /** Who from the firm takes it (employee ids). Unset on older ones, which are the CEO's. */
  attendees?: string[]
  /** Minutes before the start to ring an alarm (popup, sound and notification); unset for none. */
  alarm?: number
}

export interface Postponement {
  date: string
  time: string
  on: string
  reason?: string
}

/* ---------- Reminders & message templates ---------- */

export type ReminderRepeat = 'none' | 'monthly' | 'yearly'

/** A date someone wants to be reminded of, on top of the ones worked out from scopes, tasks and leads. */
export interface Reminder {
  id: string
  title: string
  note?: string
  /** The first (or only) date. A monthly reminder repeats on this day of the month, a yearly one on this day and month. */
  date: string
  repeat: ReminderRepeat
  /** How many days ahead it starts showing under the bell. */
  notifyDays: number
  /** The time of day (HH:MM, 24h), if it is at a set time. */
  time?: string
  /** Minutes before the time to ring an alarm (popup, sound and notification); unset for none. Needs a time. */
  alarm?: number
  /** Whose reminder it is; unset means everyone's. */
  forId?: string
  clientId?: string
  createdBy: string
  /** Dates (one per occurrence) that have been ticked off. */
  done: string[]
}

export type TemplateKey = 'status' | 'requirements' | 'gst_data'

/** Present, half day or leave. There is no separate absent: a day away is leave. */
export type AttendanceMark = 'P' | 'H' | 'L'

export interface AttendanceEntry {
  mark: AttendanceMark
  /** Time in and out, HH:MM in 24h. Only kept for days worked. */
  in?: string
  out?: string
  /** Overtime in minutes, as recorded by whoever keeps attendance. */
  ot?: number
  /** Ticked when they came in on time; false when they were late. Suggested from the time in and their working hours. */
  onTime?: boolean
}

/**
 * Days off for the whole firm on top of Sundays, such as public holidays: date -> name (may be empty).
 * They are left out of the working days, and anyone who still comes in is marked as usual.
 */
export type OffDays = Record<string, string>

/** employee id -> date -> entry */
export type Attendance = Record<string, Record<string, AttendanceEntry>>

/* ---------- Change log ---------- */

export type ChangeAction = 'add' | 'change' | 'remove' | 'sign_in'

/** One entry in the record of who changed what. Kept by the database live, and in this browser on sample data. */
export interface ChangeEntry {
  id: string
  at: string
  /** Who made the change; unset for changes made outside the app. */
  by?: string
  /** The database table: 'clients', 'client_logins', 'gst_filings'…, or 'sign_in'. */
  table: string
  recordId: string
  clientId?: string
  action: ChangeAction
  /** What the record was called at the time. */
  label?: string
  /** Field -> [before, after], or null where only the fact of a change is kept. Field names as the app has them. */
  changes?: Record<string, [unknown, unknown] | null>
}
