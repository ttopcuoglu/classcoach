import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import type { UserProfile } from '../lib/api'
import { ADMIN_GROUP_LABEL, ADMIN_NAV, adminPageFor, adminPath, type AdminGroup, type AdminPage } from '../lib/adminNav'
import { WORKSPACE_VIEWS_ON } from '../pages/evaluations/workspaceFlags'
import {
  ChartBarIcon,
  ChatBubbleIcon,
  ClipboardIcon,
  GearIcon,
  GraduationCapIcon,
  GridIcon,
  LessonPlanIcon,
  LightbulbIcon,
  SchoolIcon,
  ShieldIcon,
  TargetIcon,
  UserIcon,
  MailIcon,
  MicIcon,
} from './icons'

// The School Admin half of the one Wivoza sidebar: the workspace switch, the
// school, and the admin pages in their groups. Used by the desktop sidebar and
// the phone drawer alike (Layout), so the two can't offer different pages.

type IconComponent = (props: { className?: string }) => React.ReactElement

const ICON: Record<AdminPage, IconComponent> = {
  dashboard: GridIcon,
  engagement: ChartBarIcon,
  insights: LightbulbIcon,
  professionalLearning: GraduationCapIcon,
  coachingPriorities: TargetIcon,
  pdPlan: ChartBarIcon,
  people: UserIcon,
  lessonFormat: LessonPlanIcon,
  observationRubric: ClipboardIcon,
  canvas: GraduationCapIcon,
  organizations: ShieldIcon,
  platformUsers: ShieldIcon,
  schoolInquiries: ShieldIcon,
  leadersCorner: ChatBubbleIcon,
  evaluations: ClipboardIcon,
  observations: MicIcon,
  planReviews: LessonPlanIcon,
  walkthroughs: MailIcon,
  supervisorAssignments: UserIcon,
}

const MAIN_GROUPS: AdminGroup[] = ['overview', 'instruction', 'insights', 'coaching', 'manage']

export function adminNavLinkClasses(isActive: boolean) {
  return [
    'flex min-h-[44px] items-center gap-3 rounded-r-lg border-l-4 py-2 pl-3 pr-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-gold/70',
    isActive ? 'border-gold bg-forest-soft text-cream' : 'border-transparent text-cream/75 hover:bg-forest-soft/60 hover:text-cream',
  ].join(' ')
}

export function isAdminRole(user: UserProfile | null): boolean {
  return user != null && user.role !== 'teacher'
}

/// Leader's Corner's on/off switch. Hidden 2026-11-04 and turned back on
/// 2026-11-05 (both the user's call). Off means no menu item, the page sends
/// people away, and a level alone no longer opens School Admin; levels already
/// given are kept either way.
export const LEADERS_CORNER_ON = true

/// Leader's Corner is on for this person: a superadmin gave them a level.
/// A level alone opens the School Admin side, showing only Leader's Corner.
export function isLeader(user: UserProfile | null): boolean {
  return LEADERS_CORNER_ON && user?.leaderLevel != null
}

/// Someone the school assigned as a supervisor to at least one teacher. That
/// alone opens the School Workspace, showing their Evaluations page.
export function isSupervisor(user: UserProfile | null): boolean {
  return (user?.supervisesCount ?? 0) > 0
}

/// Has the supervisor menu (Observations, Self Evaluations, Lesson Plans): a
/// supervisor, or a school's principal (org_admin), who gets the same menu
/// whether or not anyone is assigned to them (the user's call, 2026-12-03).
export function canSupervise(user: UserProfile | null): boolean {
  return isSupervisor(user) || user?.role === 'org_admin'
}

/// No My Coaching: a supervisor or a principal who doesn't teach (the
/// default; the school admin turns on "Also teaches" in Supervisor
/// Assignments). Only the School Workspace, none of the teacher tools (the
/// user's calls, 2026-11-24 for supervisors, 2026-12-03 for principals).
export function isSupervisorOnly(user: UserProfile | null): boolean {
  return canSupervise(user) && !user?.alsoTeaches
}

/// My Coaching | School Workspace. Only for someone who can open School Admin;
/// each half opens its own home page, and which half is lit follows the
/// address, so back and forward keep it right.
export function WorkspaceSwitch({ admin, onPick }: { admin: boolean; onPick?: () => void }) {
  const navigate = useNavigate()
  const option = (on: boolean) =>
    `min-h-[40px] flex-1 rounded-lg px-2 text-[13px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-gold/70 ${
      on ? 'bg-cream text-forest shadow-sm' : 'text-cream/70 hover:text-cream'
    }`
  return (
    <div role="group" aria-label="Workspace" className="flex gap-1 rounded-xl border border-cream/10 bg-black/15 p-1">
      <button
        type="button"
        aria-pressed={!admin}
        className={option(!admin)}
        onClick={() => {
          navigate('/')
          onPick?.()
        }}
      >
        My Coaching
      </button>
      <button
        type="button"
        aria-pressed={admin}
        className={option(admin)}
        onClick={() => {
          navigate('/admin')
          onPick?.()
        }}
      >
        School Workspace
      </button>
    </div>
  )
}

function SchoolBlock({ user }: { user: UserProfile | null }) {
  const isSuperadmin = user?.role === 'superadmin'
  const name = user?.organization?.name ?? (isSuperadmin ? 'All schools' : 'Your school')
  return (
    <div className="flex items-center gap-3 rounded-xl px-3 py-2">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-forest-soft text-gold">
        <SchoolIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-snug text-cream">{name}</span>
        {isSuperadmin && <span className="block text-xs text-cream/60">Wivoza staff · pick a school on each page</span>}
      </span>
    </div>
  )
}

function AdminLink({ page, label, onPick }: { page: AdminPage; label: string; onPick?: () => void }) {
  const Icon = ICON[page]
  return (
    <NavLink to={adminPath(page)} end={page === 'dashboard'} onClick={onPick} className={({ isActive }) => adminNavLinkClasses(isActive)}>
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span className="truncate">{label}</span>
    </NavLink>
  )
}

function GroupHeading({ group }: { group: AdminGroup }) {
  return <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-cream/60">{ADMIN_GROUP_LABEL[group]}</p>
}

/// The admin pages, grouped. Settings sits under People and opens on its own
/// whenever one of its pages is the one on screen.
export function AdminNav({ user, onPick }: { user: UserProfile | null; onPick?: () => void }) {
  const location = useLocation()
  const current = adminPageFor(location.pathname)
  const isSuperadmin = user?.role === 'superadmin'
  const settingsItems = ADMIN_NAV.filter((i) => i.group === 'settings')
  const settingsActive = settingsItems.some((i) => i.page === current)
  const [settingsOpen, setSettingsOpen] = useState(settingsActive)
  const open = settingsOpen || settingsActive

  const leader = isLeader(user)
  const leaderGroup = leader && (
    <div>
      <GroupHeading group="leader" />
      <div className="mt-1.5 flex flex-col gap-1">
        {ADMIN_NAV.filter((i) => i.group === 'leader').map((i) => (
          <AdminLink key={i.page} page={i.page} label={i.label} onPick={onPick} />
        ))}
      </div>
    </div>
  )
  const supervisor = canSupervise(user)
  const instructionGroup = supervisor && <SupervisorNav onPick={onPick} />
  // A leader or supervisor without an admin role (a department head, a
  // coach, an assistant principal) gets their own pages and none of the
  // school's, which would refuse them.
  if (!isAdminRole(user)) {
    return (
      <div className="flex flex-1 flex-col gap-5">
        {supervisor && <SchoolBlock user={user} />}
        {leaderGroup}
        {instructionGroup}
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <SchoolBlock user={user} />
      {leaderGroup}
      {MAIN_GROUPS.map((group) =>
        group === 'instruction' ? (
          <div key={group} className="contents">{instructionGroup}</div>
        ) : (
        <div key={group}>
          <GroupHeading group={group} />
          <div className="mt-1.5 flex flex-col gap-1">
            {ADMIN_NAV.filter((i) => i.group === group).map((i) => (
              <AdminLink key={i.page} page={i.page} label={i.label} onPick={onPick} />
            ))}
            {/* Settings sits with Manage, right under People. */}
            {group === 'manage' && (
              <div>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setSettingsOpen(!open)}
                  className={`w-full ${adminNavLinkClasses(false)}`}
                >
                  <GearIcon className="h-[18px] w-[18px] shrink-0" />
                  <span className="flex-1 text-left">Settings</span>
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m5 7.5 5 5 5-5" />
                  </svg>
                </button>
                {open && (
                  <div className="mt-1 flex flex-col gap-1 pl-4">
                    {settingsItems.map((i) => (
                      <AdminLink key={i.page} page={i.page} label={i.label} onPick={onPick} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        ),
      )}
      {isSuperadmin && (
        <div>
          <GroupHeading group="internal" />
          <div className="mt-1.5 flex flex-col gap-1">
            {ADMIN_NAV.filter((i) => i.group === 'internal').map((i) => (
              <AdminLink key={i.page} page={i.page} label={i.label} onPick={onPick} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// The supervisor's part of the sidebar (2026-11-24), grouped by what a
// supervisor does: their teachers and reports, observing, and reviewing.
// Overview, My Teachers and Reports are views of one page
// (pages/evaluations/Workspace.tsx), told apart by ?view=.
type SupervisorLink = { to: string; label: string; icon: IconComponent; active: (path: string, view: string | null) => boolean }

const SUPERVISOR_GROUPS_ALL: { heading: string; links: SupervisorLink[] }[] = [
  {
    heading: 'Supervision',
    links: [
      { to: '/admin/evaluations', label: 'Overview', icon: GridIcon, active: (p, v) => p.startsWith('/admin/evaluations') && (v == null || v === 'overview') },
      // Each teacher's record from sent observations (2026-12-08).
      { to: '/admin/my-teachers', label: 'My Teachers', icon: UserIcon, active: (p) => p.startsWith('/admin/my-teachers') },
      { to: '/admin/evaluations?view=reports', label: 'Reports', icon: ChartBarIcon, active: (p, v) => p === '/admin/evaluations' && v === 'reports' },
    ],
  },
  {
    heading: 'Observe',
    links: [
      { to: '/admin/observations', label: 'Observations', icon: MicIcon, active: (p) => p.startsWith('/admin/observations') },
      // A short visit, written up as a letter to the teacher.
      { to: '/admin/walkthroughs', label: 'Walkthrough Notes', icon: MailIcon, active: (p) => p.startsWith('/admin/walkthroughs') },
    ],
  },
  {
    heading: 'Review',
    links: [
      // Teachers who shared a Self Evaluation, and each one's shares.
      { to: '/admin/evaluations?view=selfevals', label: 'Self Evaluations', icon: ClipboardIcon, active: (p, v) => p === '/admin/evaluations' && v === 'selfevals' },
      { to: '/admin/lesson-plan-reviews', label: 'Lesson Plans', icon: LessonPlanIcon, active: (p) => p.startsWith('/admin/lesson-plan-reviews') },
    ],
  },
]

// Overview and Reports are off for now (the user's call, 2026-11-24); My
// Teachers came back 2026-12-08 as its own page; Self Evaluations opens /admin/evaluations instead, and a
// shared Self Evaluation lights it.
const SUPERVISOR_GROUPS = WORKSPACE_VIEWS_ON
  ? SUPERVISOR_GROUPS_ALL
  : SUPERVISOR_GROUPS_ALL.map((g) => (g.heading === 'Supervision' ? { ...g, links: g.links.filter((l) => l.label === 'My Teachers') } : g)).map((g) => ({
      ...g,
      links: g.links.map((l) => (l.label === 'Self Evaluations' ? { ...l, to: '/admin/evaluations', active: (p: string) => p.startsWith('/admin/evaluations') } : l)),
    }))

function SupervisorNav({ onPick }: { onPick?: () => void }) {
  const location = useLocation()
  const view = new URLSearchParams(location.search).get('view')
  return (
    <div className="flex flex-col gap-5">
      {SUPERVISOR_GROUPS.map((g) => (
        <div key={g.heading}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-cream/60">{g.heading}</p>
          <div className="mt-1.5 flex flex-col gap-1">
            {g.links.map((l) => {
              const Icon = l.icon
              return (
                <NavLink key={l.to} to={l.to} onClick={onPick} className={() => adminNavLinkClasses(l.active(location.pathname, view))}>
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{l.label}</span>
                </NavLink>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
