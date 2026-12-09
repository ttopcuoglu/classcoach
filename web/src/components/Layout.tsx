import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout, type FocusMetric } from '../lib/api'
import type { UserProfile } from '../lib/api'
import { FOCUS_METRIC_LABELS } from '../lib/focusMetrics'
import {
  UserIcon,
  ChatBubbleIcon,
  ClipboardIcon,
  CloseIcon,
  HomeIcon,
  LessonPlanIcon,
  MailIcon,
  MenuIcon,
  MicIcon,
  TargetIcon,
  WaveformIcon,
} from './icons'
import { PLUS_MONTHLY_PRICE, PLUS_SUMMARY, INDIVIDUAL_PLAN } from '../lib/pricing'
import { isAdminPath } from '../lib/adminNav'
import { AdminNav, isAdminRole, isLeader, isSupervisor, isSupervisorOnly, WorkspaceSwitch } from './AdminSidebar'

type IconComponent = (props: { className?: string }) => React.ReactElement
type NavItem = { to: string; label: string; icon: IconComponent; subtitle?: string }
type NavGroup = { label: string; icon: IconComponent; items: NavItem[] }

// Talk It Through sits beside Home, above the groups.
//
// It is the only catch-all here: any problem, no format, nothing to set up
// first. The other four need a teacher to already know what they want — a
// recording, a scenario, a lesson, a message. Putting the "I just need to think
// out loud" door one level down, behind a group label, works against the thing
// they reach for when they are stuck at 3:40.
const TALK_IT_THROUGH: NavItem = {
  to: '/talk-to-me',
  label: 'Talk It Through',
  icon: WaveformIcon,
  subtitle: 'live voice check-in',
}

const NAV_GROUPS: NavGroup[] = [
  {
    // Not "Coaching": every tool in this sidebar is coaching, including both of
    // the ones under Plan, which are literally named Coach. A label the whole
    // product answers to cannot sort half of it. These three are what a teacher
    // does to get better; the two below are what they make for a class.
    label: 'Grow',
    icon: MicIcon,
    items: [
      { to: '/audio-coaching', label: 'Lesson Debrief', icon: MicIcon, subtitle: 'recorded-lesson report' },
      { to: '/coach-chat', label: 'Practice', icon: ChatBubbleIcon, subtitle: 'rehearse a moment' },
      // The teacher's own goals for six weeks; private unless they share (2026-12-08).
      { to: '/growth-plan', label: 'Growth Plan', icon: TargetIcon, subtitle: 'your goals, your call' },
    ],
  },
  {
    label: 'Plan',
    icon: LessonPlanIcon,
    items: [
      {
        to: '/lesson-planning',
        label: 'Planning Coach',
        icon: LessonPlanIcon,
        subtitle: 'lessons, slides & assignments',
      },
      { to: '/communications', label: 'Communication Coach', icon: MailIcon, subtitle: 'write, prepare & review' },
    ],
  },
]

// Observations a supervisor sent this teacher, under Grow, once there is one
// (pages/observations/ReceivedObservations.tsx). Hidden until then: most
// teachers will never be observed through Wivoza.
function navGroupsFor(user: UserProfile | null): NavGroup[] {
  if (!user?.observationsReceived && !user?.planReviewsReceived && !user?.walkthroughsReceived) return NAV_GROUPS
  return NAV_GROUPS.map((g) =>
    g.label === 'Grow' ? { ...g, items: [...g.items, { to: '/observations', label: 'From my supervisor', icon: ClipboardIcon, subtitle: 'observations & reviews' }] } : g,
  )
}

// Profile is not in the nav. It was a group of its own — a "Grow" header over a
// single link — which spent a section of the sidebar on the one thing every app
// puts in the same corner. It lives in the footer block below instead, on the
// name that was already sitting there not doing anything.

function navLinkClasses(isActive: boolean) {
  return [
    'flex items-center gap-3 rounded-r-lg border-l-4 py-2.5 pl-3 pr-3 text-sm font-medium transition-colors',
    isActive ? 'border-gold bg-forest-soft text-cream' : 'border-transparent text-cream/70 hover:bg-forest-soft/60 hover:text-cream',
  ].join(' ')
}

function mobileNavClasses(isActive: boolean) {
  return [
    'flex flex-col items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium',
    isActive ? 'text-terracotta' : 'text-ink-soft',
  ].join(' ')
}

export default function Layout({ user, onLogout }: { user: UserProfile | null; onLogout: () => void }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  // The phone's School Admin menu. Closes on every page change, like the
  // bottom bar's group menus.
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    setOpenGroup(null)
    setDrawerOpen(false)
  }, [location.pathname])

  // Two workspaces in one sidebar: My Coaching (the teacher's own tools, as
  // they always were) and School Admin. Which one is showing follows the
  // address, so back, forward and a shared /admin link all keep it right.
  const canAdmin = isAdminRole(user) || isLeader(user) || isSupervisor(user)
  const navGroups = navGroupsFor(user)
  // A supervisor who doesn't teach has no My Coaching side at all (2026-11-24).
  const supervisorOnly = isSupervisorOnly(user)
  const admin = canAdmin && (supervisorOnly || isAdminPath(location.pathname))

  async function handleLogout() {
    await logout().catch(() => {})
    // Land on the home page rather than leaving the signed-out visitor on
    // whatever app URL they were on (/admin, /profile...).
    navigate('/', { replace: true })
    onLogout()
  }

  function isGroupActive(group: NavGroup) {
    return group.items.some((item) => location.pathname.startsWith(item.to))
  }

  const focusMetric = user?.focusMetric as FocusMetric | null | undefined
  // Covers a school plan, admins and review accounts too — `plan` alone only
  // reflects a personal subscription.
  const hasPlus = user?.plusAccess != null || user?.plan === 'plus'
  return (
    <div className="flex min-h-screen bg-cream text-ink print:min-h-0 print:bg-white">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-forest md:flex md:flex-col print:!hidden">
        <div className="flex flex-col items-start gap-1 px-6 py-6">
          <img src="/logo/wivoza-lockup-dark.png" alt="Wivoza" className="h-10 w-auto" />
          <p className="text-[11px] text-cream/50">Practice. Reflect. Grow.</p>
        </div>
        {canAdmin && !supervisorOnly && (
          <div className="px-3 pb-4">
            <WorkspaceSwitch admin={admin} />
          </div>
        )}
        {admin ? (
          <nav aria-label="School Workspace" className="flex flex-1 flex-col overflow-y-auto px-3 pb-4">
            <AdminNav user={user} />
          </nav>
        ) : (
        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4">
          <div className="flex flex-col gap-1">
            <NavLink to="/" end className={({ isActive }) => navLinkClasses(isActive)}>
              <HomeIcon className="h-5 w-5" />
              Home
            </NavLink>
            <NavLink to={TALK_IT_THROUGH.to} className={({ isActive }) => navLinkClasses(isActive)}>
              <TALK_IT_THROUGH.icon className="h-5 w-5 shrink-0" />
              <span className="flex flex-col leading-tight">
                <span>{TALK_IT_THROUGH.label}</span>
                <span className="text-xs font-normal text-cream/50">{TALK_IT_THROUGH.subtitle}</span>
              </span>
            </NavLink>
          </div>

          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-cream/40">{group.label}</p>
              <div className="mt-1.5 flex flex-col gap-1">
                {group.items.map(({ to, label, icon: Icon, subtitle }) => (
                  <NavLink key={to} to={to} className={({ isActive }) => navLinkClasses(isActive)}>
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="flex flex-col leading-tight">
                      <span>{label}</span>
                      {subtitle && <span className="text-xs font-normal text-cream/50">{subtitle}</span>}
                    </span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        )}

        {/* Real data only — the teacher's own chosen My Growth focus metric,
            not an invented streak or weekly-action count. */}
        {!admin && (
        <div className="mx-3 mb-3 rounded-2xl bg-forest-soft p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gold-tint text-terracotta-600">
            <TargetIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-cream">Your focus</p>
          <p className="mt-0.5 text-xs text-cream/60">
            {focusMetric ? FOCUS_METRIC_LABELS[focusMetric] : 'Not set yet'}
          </p>
          <Link to="/audio-coaching" className="mt-2.5 inline-block text-xs font-semibold text-gold hover:underline">
            View your trends →
          </Link>
        </div>
        )}

        {INDIVIDUAL_PLAN && user != null && !hasPlus && !admin && (
          <div className="mx-3 mb-3 rounded-2xl bg-gold-tint p-4">
            <p className="text-sm font-semibold text-terracotta-600">Wivoza Plus</p>
            <p className="mt-1 text-xs text-forest/70">
              {PLUS_SUMMARY}
            </p>
            <Link
              to="/profile"
              className="mt-2.5 inline-block rounded-lg bg-terracotta-600 px-3 py-1.5 text-xs font-semibold text-cream hover:bg-terracotta"
            >
              Upgrade — {PLUS_MONTHLY_PRICE}/month
            </Link>
          </div>
        )}

        <div className="flex items-center gap-2.5 border-t border-cream/10 px-6 py-4">
          <NavLink
            to="/profile"
            className={({ isActive }) =>
              `flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5 -mx-2 transition-colors ${
                isActive ? 'bg-cream/10' : 'hover:bg-cream/5'
              }`
            }
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-bold text-forest">
              {(user?.name?.[0] ?? user?.email?.[0] ?? '?').toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-sm font-medium text-cream">{user?.name || user?.email}</span>
              <span className="block text-xs text-cream/50">Profile &amp; settings</span>
            </span>
          </NavLink>
          <button
            type="button"
            onClick={handleLogout}
            className="shrink-0 text-xs font-medium text-cream/50 hover:text-cream"
          >
            Log out
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen flex-1 flex-col print:min-h-0">
        {/* Mobile top bar */}
        <header className="flex items-center justify-between border-b border-hairline bg-cream-card px-4 py-3 md:hidden print:!hidden">
          <div className="flex items-center gap-3">
            {admin && (
              <button
                type="button"
                aria-label="Open the School Workspace menu"
                onClick={() => setDrawerOpen(true)}
                className="-ml-1 flex h-10 w-10 items-center justify-center rounded-lg text-forest hover:bg-cream"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
            )}
            <img src="/logo/wivoza-lockup-light.png" alt="Wivoza" className="h-6 w-auto" />
          </div>
          <div className="flex items-center gap-4">
            {canAdmin && !admin && !supervisorOnly && (
              <Link to="/admin" className="text-sm font-semibold text-forest">
                School Workspace
              </Link>
            )}
            <button type="button" onClick={handleLogout} className="text-sm font-medium text-ink-soft">
              Log out
            </button>
          </div>
        </header>

        {/* School Admin on a phone: the same menu as the sidebar, in a drawer,
            with the switch back to My Coaching at the top. */}
        {admin && drawerOpen && (
          <div className="fixed inset-0 z-30 md:hidden print:!hidden" role="dialog" aria-modal="true" aria-label="School Workspace menu">
            <button type="button" aria-label="Close the menu" className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
            <div className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col overflow-y-auto bg-forest px-3 py-4 shadow-xl">
              <div className="mb-4 flex items-center justify-between px-3">
                <img src="/logo/wivoza-lockup-dark.png" alt="Wivoza" className="h-8 w-auto" />
                <button
                  type="button"
                  aria-label="Close the menu"
                  onClick={() => setDrawerOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-cream/80 hover:bg-forest-soft"
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
              </div>
              {!supervisorOnly && (
                <div className="mb-4">
                  <WorkspaceSwitch admin={admin} onPick={() => setDrawerOpen(false)} />
                </div>
              )}
              <AdminNav user={user} onPick={() => setDrawerOpen(false)} />
            </div>
          </div>
        )}

        {INDIVIDUAL_PLAN && user != null && !hasPlus && (
          <Link
            to="/profile"
            className="block bg-gold-tint px-4 py-2 text-center text-xs font-semibold text-terracotta-600 md:hidden print:!hidden"
          >
            Get Lesson Debrief, Planning Coach and more — Upgrade to Wivoza Plus →
          </Link>
        )}

        <main className={`flex-1 px-4 py-6 md:px-10 md:py-10 md:pb-10 print:!p-0 ${admin ? 'pb-10' : 'pb-24'}`}>
          {/* Reading width everywhere except the admin reports, which carry their
              own section menu beside the content — at the reading width that
              left the dashboards about 670px, too narrow for a row of stats. */}
          {/* Planning Coach's Lesson Workspace widens the same way while a lesson
              and its tools column are on screen (it sets data-workspace); the
              form before it keeps the reading width. */}
          <div
            className={`mx-auto w-full ${
              location.pathname.startsWith('/admin') ? 'max-w-6xl' : 'max-w-4xl has-[[data-workspace]]:max-w-6xl'
            }`}
          >
            <Outlet />
          </div>
        </main>

        {/* Mobile bottom nav — Home, one button per category, then You. A
            category with a single tool links straight to it; one with several
            (Coaching, Plan) pops a small menu open above the button instead of
            picking one page for the user. Profile is the last slot rather than
            a category of its own, matching the account block the sidebar puts
            in the same corner on a wide screen. */}
        {!admin && (
        <nav className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-around border-t border-hairline bg-cream-card py-2 md:hidden print:!hidden">
          <NavLink to="/" end className={({ isActive }) => mobileNavClasses(isActive)}>
            <HomeIcon className="h-5 w-5" />
            Home
          </NavLink>

          {/* "Talk" rather than the full name — this bar has five slots now and
              the label has to survive a narrow phone. */}
          <NavLink to={TALK_IT_THROUGH.to} className={({ isActive }) => mobileNavClasses(isActive)}>
            <TALK_IT_THROUGH.icon className="h-5 w-5" />
            Talk
          </NavLink>

          {navGroups.map((group) => {
            const GroupIcon = group.icon
            if (group.items.length === 1) {
              const item = group.items[0]
              return (
                <NavLink key={group.label} to={item.to} className={({ isActive }) => mobileNavClasses(isActive)}>
                  <GroupIcon className="h-5 w-5" />
                  {group.label}
                </NavLink>
              )
            }

            const open = openGroup === group.label
            return (
              <div key={group.label} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenGroup(open ? null : group.label)}
                  className={mobileNavClasses(isGroupActive(group) || open)}
                >
                  <GroupIcon className="h-5 w-5" />
                  {group.label}
                </button>
                {open && (
                  <div className="absolute bottom-full right-1/2 mb-2 w-44 translate-x-1/2 rounded-xl border border-hairline bg-cream-card p-1.5 shadow-lg">
                    {group.items.map(({ to, label, icon: SubIcon, subtitle }) => (
                      <Link
                        key={to}
                        to={to}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink hover:bg-cream"
                      >
                        <SubIcon className="h-4 w-4 shrink-0" />
                        <span className="flex flex-col leading-tight">
                          <span>{label}</span>
                          {subtitle && <span className="text-[11px] font-normal text-ink-soft">{subtitle}</span>}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )
          })}

          <NavLink to="/profile" className={({ isActive }) => mobileNavClasses(isActive)}>
            <UserIcon className="h-5 w-5" />
            You
          </NavLink>
        </nav>
        )}
      </div>
    </div>
  )
}
