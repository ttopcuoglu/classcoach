import { GoogleOAuthProvider } from '@react-oauth/google'
import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import Layout from './components/Layout'
import { canSupervise, isLeader, isSupervisor, isSupervisorOnly } from './components/AdminSidebar'
import Landing from './pages/Landing'
import { getMe, type UserProfile } from './lib/api'
import { applyPageMeta } from './lib/pageMeta'
import { signInFromTelegram } from './lib/telegramWebApp'

// Landing and Layout stay eager — Landing is the first thing every signed-out
// visitor sees (rendered directly by RequireAuth below, not just its own
// route) and Layout is needed immediately after login. Every other page is
// lazy so a new visitor's first load only ever downloads the code for the
// page they're actually looking at, not the entire authenticated app.
const Home = lazy(() => import('./pages/Home'))
const Practice = lazy(() => import('./pages/Practice'))
const Communications = lazy(() => import('./pages/Communications'))
const Profile = lazy(() => import('./pages/Profile'))
const Export = lazy(() => import('./pages/Export'))
const Shared = lazy(() => import('./pages/Shared'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const AudioCoaching = lazy(() => import('./pages/AudioCoaching'))
const AudioCoachingExport = lazy(() => import('./pages/AudioCoachingExport'))
const Evaluations = lazy(() => import('./pages/Evaluations'))
const ObserverPages = lazy(() => import('./pages/observations/ObserverPages'))
const ReceivedObservations = lazy(() => import('./pages/observations/ReceivedObservations'))
const GrowthPlan = lazy(() => import('./pages/GrowthPlan'))
const PlanReviewPages = lazy(() => import('./pages/planReviews/PlanReviewPages'))
const ReceivedPlanReview = lazy(() => import('./pages/planReviews/ReceivedPlanReview'))
const WalkthroughPages = lazy(() => import('./pages/walkthroughs/WalkthroughPages'))
const MyTeachers = lazy(() => import('./pages/MyTeachers'))
const ReceivedWalkthrough = lazy(() => import('./pages/walkthroughs/ReceivedWalkthrough'))
const LessonPlanning = lazy(() => import('./pages/LessonPlanning'))
const AssignmentCoachExport = lazy(() => import('./pages/AssignmentCoachExport'))
const LessonPlanExport = lazy(() => import('./pages/LessonPlanExport'))
const TalkItThroughExport = lazy(() => import('./pages/TalkItThroughExport'))
const AskPracticeExport = lazy(() => import('./pages/AskPracticeExport'))
const CommunicationExport = lazy(() => import('./pages/CommunicationExport'))
const AdminPilotReport = lazy(() => import('./pages/AdminPilotReport'))
const LeadersCorner = lazy(() => import('./pages/LeadersCorner'))
const TalkToMe = lazy(() => import('./pages/TalkToMe'))
const Onboarding = lazy(() => import('./pages/Onboarding'))
const LtiConnect = lazy(() => import('./pages/LtiConnect'))
const Terms = lazy(() => import('./pages/Terms'))
const Guide = lazy(() => import('./pages/Guide'))
const GuideTalkItThrough = lazy(() => import('./pages/GuideTalkItThrough'))
const GuideLessonDebrief = lazy(() => import('./pages/GuideLessonDebrief'))
const GuideAskPractice = lazy(() => import('./pages/GuideAskPractice'))
const GuideLessonPlanning = lazy(() => import('./pages/GuideLessonPlanning'))
const GuideAssignmentCoach = lazy(() => import('./pages/GuideAssignmentCoach'))
const GuideCommunicationCoach = lazy(() => import('./pages/GuideCommunicationCoach'))
const Faq = lazy(() => import('./pages/Faq'))
const ClassroomRecording = lazy(() => import('./pages/ClassroomRecording'))
// The home page as a slideshow, on trial; not linked from anywhere.
const Tour = lazy(() => import('./pages/Tour'))
const Research = lazy(() => import('./pages/Research'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))

function RouteFallback() {
  // The backend can take up to ~30s to respond on its very first request
  // after a period of inactivity (the Render instance spinning back up) —
  // a bare, unchanging "Loading..." during that wait reads as broken and
  // risks a teacher giving up. Swap to a more specific, reassuring message
  // once it's clearly not just a normal fast load.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-cream">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-terracotta border-t-transparent" aria-hidden="true" />
      <p className="max-w-xs text-center text-sm text-ink-soft">
        {slow ? "Still on it — this can take up to 30 seconds if the server's been idle." : 'Loading...'}
      </p>
    </div>
  )
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string

function RequireAuth({
  user,
  loading,
  onSignedIn,
  children,
}: {
  user: UserProfile | null
  loading: boolean
  onSignedIn: () => void
  children: React.ReactNode
}) {
  const location = useLocation()
  if (loading) return <RouteFallback />
  if (!user) return <Landing onSignedIn={onSignedIn} />
  if (user.onboardingCompletedAt == null && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />
  }
  return <>{children}</>
}

// Keeps the document title, description and canonical link in step with the
// current route (see lib/pageMeta.ts).
function PageMeta() {
  const { pathname } = useLocation()
  useEffect(() => {
    applyPageMeta(pathname)
  }, [pathname])
  return null
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  function refreshUser(retriesLeft = 0): Promise<void> {
    setLoading(true)
    return getMe()
      .then((profile) => {
        setUser(profile)
        setLoading(false)
      })
      .catch(async () => {
        // Right after bouncing back from an external redirect (e.g. Stripe
        // Checkout), some browsers briefly withhold the session cookie from
        // this first cross-origin request — retry a couple of times before
        // concluding the user is actually signed out.
        if (retriesLeft > 0) {
          await new Promise((resolve) => setTimeout(resolve, 700))
          return refreshUser(retriesLeft - 1)
        }
        setUser(null)
        setLoading(false)
      })
  }

  useEffect(() => {
    const cameFromCheckout = new URLSearchParams(window.location.search).get('upgraded') === 'true'
    // Inside Telegram the chat itself proves who this is, so trade its
    // signed blob for a session before falling back to asking for one.
    // Returns null immediately anywhere else, including on a reload in
    // Telegram — where the session cookie from the first load takes over.
    void signInFromTelegram().then((profile) => {
      if (profile) {
        setUser(profile)
        setLoading(false)
        return
      }
      void refreshUser(cameFromCheckout ? 3 : 0)
    })
  }, [])

  function handleLogout() {
    setUser(null)
  }

  // A quiet re-read of the signed-in user, for when someone changes their own
  // account from inside the app — no loading state, so the page they are on
  // stays put while the sidebar catches up.
  function refreshMe() {
    getMe()
      .then(setUser)
      .catch(() => {})
  }

  // The teacher tools, which a supervisor who doesn't teach never sees: they
  // land on the supervisor Overview instead (2026-11-24).
  // A principal lands on their Dashboard; a supervisor on Self Evaluations.
  const teacherOnly = (page: React.ReactElement) =>
    isSupervisorOnly(user) ? <Navigate to={user?.role === 'org_admin' ? '/admin' : '/admin/evaluations'} replace /> : page

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <BrowserRouter>
        <PageMeta />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="shared/:type/:token" element={<Shared />} />
            <Route path="terms" element={<Terms />} />
            {/* Outside RequireAuth: it signs people in itself, and a new account
                connects Canvas before onboarding rather than losing the link. */}
            <Route
              path="lti/connect"
              element={loading ? <RouteFallback /> : <LtiConnect user={user} onSignedIn={refreshUser} onSignedOut={handleLogout} />}
            />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="guide" element={<Guide />} />
            <Route path="guide/talk-it-through" element={<GuideTalkItThrough />} />
            <Route path="guide/lesson-debrief" element={<GuideLessonDebrief />} />
            <Route path="guide/ask-practice" element={<GuideAskPractice />} />
            <Route path="guide/lesson-planning" element={<GuideLessonPlanning />} />
            <Route path="guide/assignment-coach" element={<GuideAssignmentCoach />} />
            <Route path="guide/communication-coach" element={<GuideCommunicationCoach />} />
            <Route path="faq" element={<Faq />} />
            <Route path="classroom-recording" element={<ClassroomRecording />} />
            <Route path="tour" element={<Tour />} />
            <Route path="research" element={<Research />} />
            {/* No public schools pitch since 2026-11-04: access is given to
                schools one by one. The page is kept in pages/ForSchools.tsx. */}
            <Route path="for-schools" element={<Navigate to="/" replace />} />
            <Route
              path="onboarding"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <Onboarding onDone={refreshUser} />
                </RequireAuth>
              }
            />
            <Route
              path="export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <Export />
                </RequireAuth>
              }
            />
            <Route
              path="admin/pilot-report"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  {user != null && user.role !== 'teacher' ? <AdminPilotReport /> : <Navigate to="/" replace />}
                </RequireAuth>
              }
            />
            <Route
              path="audio-coaching/:id/export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <AudioCoachingExport />
                </RequireAuth>
              }
            />
            <Route
              path="lesson-planning/:id/export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <LessonPlanExport />
                </RequireAuth>
              }
            />
            <Route
              path="talk-to-me/:id/export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <TalkItThroughExport />
                </RequireAuth>
              }
            />
            <Route
              path="ask-practice/:kind/:id/export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <AskPracticeExport />
                </RequireAuth>
              }
            />
            <Route
              path="communications/:kind/:id/export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <CommunicationExport />
                </RequireAuth>
              }
            />
            <Route
              path="assignment-coach/:id/export"
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <AssignmentCoachExport />
                </RequireAuth>
              }
            />
            <Route
              element={
                <RequireAuth user={user} loading={loading} onSignedIn={refreshUser}>
                  <Layout user={user} onLogout={handleLogout} />
                </RequireAuth>
              }
            >
              <Route index element={teacherOnly(<Home />)} />
              {/* Inside the Layout, not beside it. The page gave up its own
                  full-screen chrome — the forest bar and the Exit button in it —
                  so out here it had no navigation of any kind. */}
              <Route path="talk-to-me" element={teacherOnly(<TalkToMe />)} />
              <Route path="coach-chat" element={teacherOnly(<Practice />)} />
              <Route path="communications" element={teacherOnly(<Communications />)} />
              <Route path="audio-coaching" element={teacherOnly(<AudioCoaching />)} />
              {/* Self Evaluations teachers shared with this person as their
                  supervisor; the server decides what each person can see. */}
              {/* The supervisor's old page, now Evaluations in the School Workspace. */}
              <Route path="shared-self-evals" element={<Navigate to="/admin/evaluations" replace />} />
              <Route path="shared-self-evals/:sessionId" element={<SharedSelfEvalRedirect />} />
              {/* Observations a supervisor sent this teacher (read-only). */}
              {/* The teacher's own Growth Plan (routes/growthPlan.ts). */}
              <Route path="growth-plan" element={teacherOnly(<GrowthPlan />)} />
              <Route path="observations" element={<ReceivedObservations />} />
              <Route path="observations/:id" element={<ReceivedObservations />} />
              <Route path="plan-reviews/:id" element={<ReceivedPlanReview />} />
              <Route path="walkthroughs/:id" element={<ReceivedWalkthrough />} />
              <Route path="lesson-planning" element={teacherOnly(<LessonPlanning />)} />
              {/* Assignment Coach is a chip inside Planning Coach now. The
                  route stays as a redirect: it is in the guide, in Home's cards
                  and in teachers' bookmarks. */}
              <Route path="assignment-coach" element={<Navigate to="/lesson-planning?tab=assignment" replace />} />
              <Route path="profile" element={<Profile />} />
              {/* Always registered, so /admin never falls through to a blank page
                  (e.g. right after logging out on it) — a teacher is sent home. */}
              {/* Leader's Corner: anyone a superadmin gave a level, admin role or
                  not. The server checks the level on every call. */}
              <Route
                path="admin/leaders-corner"
                element={isLeader(user) ? <LeadersCorner /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              {/* Evaluations: anyone the school made a supervisor, admin role or
                  not. The server reads only what was shared with them. */}
              <Route
                path="admin/evaluations"
                element={canSupervise(user) ? <Evaluations user={user} /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              <Route
                path="admin/evaluations/:sessionId"
                element={canSupervise(user) ? <Evaluations user={user} /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              {/* Lesson Plan Eval: only for supervisors (routes/planReviews.ts). */}
              <Route
                path="admin/lesson-plan-reviews"
                element={canSupervise(user) ? <PlanReviewPages /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              <Route
                path="admin/lesson-plan-reviews/:id"
                element={canSupervise(user) ? <PlanReviewPages /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              {/* My Teachers: each teacher's record from sent observations (routes/myTeachers.ts). */}
              <Route
                path="admin/my-teachers"
                element={canSupervise(user) ? <MyTeachers /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              <Route
                path="admin/my-teachers/:teacherId"
                element={canSupervise(user) ? <MyTeachers /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              {/* Walkthroughs: supervisors and principals (routes/walkthroughs.ts). */}
              <Route
                path="admin/walkthroughs"
                element={canSupervise(user) ? <WalkthroughPages /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              <Route
                path="admin/walkthroughs/:id"
                element={canSupervise(user) ? <WalkthroughPages /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              {/* Observations: also only for supervisors (routes/observations.ts). */}
              <Route
                path="admin/observations"
                element={canSupervise(user) ? <ObserverPages /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              <Route
                path="admin/observations/:id"
                element={canSupervise(user) ? <ObserverPages /> : <Navigate to={user != null && user.role !== 'teacher' ? '/admin' : '/'} replace />}
              />
              <Route
                path="admin/*"
                element={
                  user != null && user.role !== 'teacher' ? (
                    <AdminDashboard onOwnAccountChanged={refreshMe} />
                  ) : isLeader(user) ? (
                    // A leader without an admin role has one page on this side.
                    <Navigate to="/admin/leaders-corner" replace />
                  ) : isSupervisor(user) ? (
                    <Navigate to="/admin/evaluations" replace />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </GoogleOAuthProvider>
  )
}

function SharedSelfEvalRedirect() {
  const { sessionId } = useParams()
  return <Navigate to={`/admin/evaluations/${sessionId ?? ''}`} replace />
}
