import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { OAuth2Client } from 'google-auth-library'
import { Router } from 'express'
import { checkLoginRateLimit, requireAuth, SAFE_USER_OMIT, SESSION_COOKIE, signSession, signWsToken, USER_INCLUDE_ORG } from '../lib/auth.ts'
import { verifyAppleIdentityToken } from '../lib/appleAuth.ts'
import jwt from 'jsonwebtoken'
import {
  authorizeUrl as microsoftAuthorizeUrl,
  exchangeCode as exchangeMicrosoftCode,
  MicrosoftAuthError,
  microsoftApp,
  pkcePair,
  safeNext,
  verifyIdToken as verifyMicrosoftIdToken,
} from '../lib/microsoftAuth.ts'
import { withPlusAccess } from '../lib/billing.ts'
import { admitNewAccount, resolveSignInRole } from '../lib/organization.ts'
import { sendNoPasswordEmail, sendPasswordResetEmail } from '../lib/authEmail.ts'
import { prisma } from '../lib/prisma.ts'
import { verifyWebAppInitData } from '../lib/telegramWebApp.ts'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8
const PASSWORD_SALT_ROUNDS = 10
const GENERIC_LOGIN_ERROR = 'Invalid email or password.'

export const authRouter = Router()

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID
if (!GOOGLE_CLIENT_ID) {
  console.warn('[auth] GOOGLE_CLIENT_ID is not set — Google sign-in will fail. Add it to server/.env')
}

// A Google ID token's `aud` claim is always the client ID it was issued
// for — the iOS app's own OAuth client, not the web app's. verifyIdToken
// rejects the token unless its `aud` is in the accepted list, so both
// client IDs have to be accepted here for one backend to serve both apps.
const GOOGLE_IOS_CLIENT_ID = process.env.GOOGLE_IOS_CLIENT_ID
const GOOGLE_AUDIENCE = [GOOGLE_CLIENT_ID, GOOGLE_IOS_CLIENT_ID].filter(
  (id): id is string => typeof id === 'string' && id.length > 0,
)

const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID)

// verifyIdToken() needs Google's public signing certs and caches them
// in-process once fetched — otherwise the very first real sign-in after
// each server (re)start pays for that network round-trip itself, which can
// be slow. Fetch them proactively at startup so they're already warm.
if (GOOGLE_CLIENT_ID) {
  googleClient.getFederatedSignonCertsAsync().catch((err) => {
    console.warn('[auth] failed to pre-warm Google sign-on certs:', err)
  })
}

// The native app is Sign in with Apple's "client" directly (no separate
// Services ID the way a web flow needs) — Apple's identity token's `aud`
// claim is just the app's own Bundle ID.
const APPLE_BUNDLE_ID = process.env.APPLE_BUNDLE_ID || 'com.wivoza.app'

const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
)

const isProd = process.env.NODE_ENV === 'production'

export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProd,
  // Frontend and backend live on different Render subdomains in production,
  // so the cookie must be sent cross-site — 'none' requires 'secure: true'.
  sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
}

authRouter.post('/google', async (req, res) => {
  const { credential, joinCode } = req.body ?? {}
  if (typeof credential !== 'string') {
    res.status(400).json({ error: 'credential is required' })
    return
  }

  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_AUDIENCE })
    const payload = ticket.getPayload()
    if (!payload?.sub || !payload.email) {
      res.status(401).json({ error: 'Invalid Google credential' })
      return
    }

    const isSuperadmin = ADMIN_EMAILS.has(payload.email.toLowerCase())

    // Find by googleId first; if this Google account has never signed in
    // here, check whether a password account already owns this email and
    // link Google onto it instead of trying to create a second row with the
    // same @unique email (which would otherwise throw once password
    // accounts exist).
    let user = await prisma.user.findUnique({
      where: { googleId: payload.sub },
      omit: SAFE_USER_OMIT,
      include: USER_INCLUDE_ORG,
    })
    if (!user) {
      const byEmail = await prisma.user.findUnique({
        where: { email: payload.email },
        omit: SAFE_USER_OMIT,
        include: USER_INCLUDE_ORG,
      })
      if (byEmail) {
        const { role, organizationId } = await resolveSignInRole(payload.email, isSuperadmin, byEmail)
        user = await prisma.user.update({
          where: { id: byEmail.id },
          data: { googleId: payload.sub, name: byEmail.name ?? payload.name ?? null, role, organizationId },
          omit: SAFE_USER_OMIT,
          include: USER_INCLUDE_ORG,
        })
      } else {
        const admitted = await admitNewAccount(payload.email, isSuperadmin, joinCode)
        if ('error' in admitted) {
          res.status(403).json({ error: admitted.error, codeRequired: true })
          return
        }
        const { role, organizationId } = admitted
        user = await prisma.user.create({
          data: {
            googleId: payload.sub,
            email: payload.email,
            name: payload.name ?? null,
            role,
            organizationId,
            termsAcceptedAt: new Date(),
          },
          omit: SAFE_USER_OMIT,
          include: USER_INCLUDE_ORG,
        })
      }
    } else {
      // Re-derived on every sign-in so a change to ADMIN_EMAILS or an org's
      // adminEmails takes effect — without flattening a school admin back
      // to "teacher", which is what a bare superadmin/teacher check did.
      const { role, organizationId } = await resolveSignInRole(payload.email, isSuperadmin, user)
      user = await prisma.user.update({
        where: { id: user.id },
        // Google fills in a missing name but never replaces one — the
        // teacher may have changed it in Profile, or an admin on the roster.
        data: { email: payload.email, name: user.name ?? payload.name ?? null, role, organizationId },
        omit: SAFE_USER_OMIT,
        include: USER_INCLUDE_ORG,
      })
    }

    if (user.suspendedAt) {
      res.status(403).json({ error: 'This account has been suspended. Contact your administrator.' })
      return
    }

    const token = signSession({ userId: user.id, role: user.role })
    res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS)
    res.json({ ...user, token })
  } catch (error) {
    console.error('[auth] Google sign-in failed:', error)
    res.status(401).json({ error: 'Could not verify Google credential' })
  }
})

// ---------------------------------------------------------------------------
// Sign in with Microsoft — a full-page redirect there and back (see
// lib/microsoftAuth.ts for why the email is trusted only when verified).
// ---------------------------------------------------------------------------

const APP_URL = (process.env.APP_URL ?? 'https://www.wivoza.com').replace(/\/$/, '')
const MICROSOFT_REDIRECT = `${APP_URL}/api/auth/microsoft/callback`
const MS_STATE_COOKIE = 'ms_signin'

/// Which sign-in buttons the page shows. Google's is always there; the
/// Microsoft one waits for its app registration.
authRouter.get('/providers', (_req, res) => {
  res.json({ microsoft: !!microsoftApp(MICROSOFT_REDIRECT) })
})

authRouter.get('/microsoft/start', (req, res) => {
  const next = safeNext(req.query.next)
  const app = microsoftApp(MICROSOFT_REDIRECT)
  if (!app) {
    res.redirect(302, `${APP_URL}${next}${next.includes('?') ? '&' : '?'}authError=microsoft-unavailable`)
    return
  }
  const state = randomBytes(24).toString('base64url')
  const nonce = randomBytes(24).toString('base64url')
  const { verifier, challenge } = pkcePair()
  res.cookie(MS_STATE_COOKIE, jwt.sign({ purpose: 'ms-signin', state, nonce, verifier, next }, process.env.JWT_SECRET ?? '', { expiresIn: 600 }), {
    httpOnly: true,
    secure: isProd,
    // Microsoft sends the browser back with a top-level GET, which carries a
    // Lax cookie; nothing cross-site needs it.
    sameSite: 'lax',
    path: '/api/auth/microsoft',
    maxAge: 600_000,
  })
  res.redirect(302, microsoftAuthorizeUrl(app, { state, nonce, challenge }))
})

authRouter.get('/microsoft/callback', async (req, res) => {
  const cookie = req.cookies?.[MS_STATE_COOKIE]
  res.clearCookie(MS_STATE_COOKIE, { path: '/api/auth/microsoft' })
  let started: { state: string; nonce: string; verifier: string; next: string } | null = null
  try {
    const payload = jwt.verify(String(cookie ?? ''), process.env.JWT_SECRET ?? '') as { purpose?: string; state: string; nonce: string; verifier: string; next: string }
    if (payload.purpose === 'ms-signin') started = payload
  } catch {
    started = null
  }
  const next = started ? safeNext(started.next) : '/'
  const fail = (reason: string) => res.redirect(302, `${APP_URL}${next}${next.includes('?') ? '&' : '?'}authError=${reason}`)

  const { code, state, error } = req.query as Record<string, string | undefined>
  if (!started || state !== started.state) return fail('microsoft-expired')
  if (error || !code) return fail(error === 'access_denied' ? 'microsoft-cancelled' : 'microsoft-failed')
  const app = microsoftApp(MICROSOFT_REDIRECT)
  if (!app) return fail('microsoft-unavailable')

  let identity
  try {
    identity = await verifyMicrosoftIdToken(await exchangeMicrosoftCode(app, code, started.verifier), app.clientId, started.nonce)
  } catch (err) {
    console.warn('[auth] Microsoft sign-in refused:', err instanceof MicrosoftAuthError ? err.message : err)
    return fail('microsoft-failed')
  }

  try {
    let user = await prisma.user.findUnique({ where: { microsoftId: identity.microsoftId }, omit: SAFE_USER_OMIT, include: USER_INCLUDE_ORG })
    if (!user) {
      // First time with this Microsoft account. Only a verified email may
      // find an existing account or start a new one.
      if (!identity.email || !identity.emailVerified) return fail('microsoft-unverified')
      const isSuperadmin = ADMIN_EMAILS.has(identity.email)
      const byEmail = await prisma.user.findUnique({ where: { email: identity.email }, omit: SAFE_USER_OMIT, include: USER_INCLUDE_ORG })
      if (byEmail) {
        if (byEmail.microsoftId) return fail('microsoft-other-account')
        const { role, organizationId } = await resolveSignInRole(identity.email, isSuperadmin, byEmail)
        user = await prisma.user.update({
          where: { id: byEmail.id },
          data: { microsoftId: identity.microsoftId, name: byEmail.name ?? identity.name, role, organizationId },
          omit: SAFE_USER_OMIT,
          include: USER_INCLUDE_ORG,
        })
      } else {
        // A redirect carries no school code, so only someone already
        // invited (a listed school admin) can start an account this way.
        const admitted = await admitNewAccount(identity.email, isSuperadmin, null)
        if ('error' in admitted) return fail('code-required')
        const { role, organizationId } = admitted
        user = await prisma.user.create({
          data: { microsoftId: identity.microsoftId, email: identity.email, name: identity.name, role, organizationId, termsAcceptedAt: new Date() },
          omit: SAFE_USER_OMIT,
          include: USER_INCLUDE_ORG,
        })
      }
    } else {
      // The same re-derivation Google sign-in does, from the account's own
      // email — never the Microsoft one, which may not be verified.
      const { role, organizationId } = await resolveSignInRole(user.email, ADMIN_EMAILS.has(user.email), user)
      user = await prisma.user.update({ where: { id: user.id }, data: { role, organizationId }, omit: SAFE_USER_OMIT, include: USER_INCLUDE_ORG })
    }

    if (user.suspendedAt) return fail('suspended')
    res.cookie(SESSION_COOKIE, signSession({ userId: user.id, role: user.role }), COOKIE_OPTIONS)
    res.redirect(302, `${APP_URL}${next}`)
  } catch (err) {
    console.error('[auth] Microsoft sign-in failed:', err)
    fail('microsoft-failed')
  }
})

authRouter.post('/apple', async (req, res) => {
  const { credential, joinCode } = req.body ?? {}
  if (typeof credential !== 'string') {
    res.status(400).json({ error: 'credential is required' })
    return
  }

  try {
    const payload = await verifyAppleIdentityToken(credential, APPLE_BUNDLE_ID)
    if (!payload.sub || !payload.email) {
      res.status(401).json({ error: 'Invalid Apple credential' })
      return
    }

    const email = (payload.email as string).toLowerCase()
    const isSuperadmin = ADMIN_EMAILS.has(email)

    // No stable Apple-account column exists (unlike googleId) — matching
    // by email keeps this migration-free, same tradeoff the Google route
    // already accepts for its own email-based linking fallback above.
    let user = await prisma.user.findUnique({
      where: { email },
      omit: SAFE_USER_OMIT,
      include: USER_INCLUDE_ORG,
    })
    if (!user) {
      const admitted = await admitNewAccount(email, isSuperadmin, joinCode)
      if ('error' in admitted) {
        res.status(403).json({ error: admitted.error, codeRequired: true })
        return
      }
      const { role, organizationId } = admitted
      user = await prisma.user.create({
        data: {
          email,
          role,
          organizationId,
          termsAcceptedAt: new Date(),
        },
        omit: SAFE_USER_OMIT,
        include: USER_INCLUDE_ORG,
      })
    } else {
      const { role, organizationId } = await resolveSignInRole(email, isSuperadmin, user)
      if (role !== user.role || (organizationId && organizationId !== user.organizationId)) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: { role, organizationId },
          omit: SAFE_USER_OMIT,
          include: USER_INCLUDE_ORG,
        })
      }
    }

    if (user.suspendedAt) {
      res.status(403).json({ error: 'This account has been suspended. Contact your administrator.' })
      return
    }

    const token = signSession({ userId: user.id, role: user.role })
    res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS)
    res.json({ ...user, token })
  } catch (error) {
    console.error('[auth] Apple sign-in failed:', error)
    res.status(401).json({ error: 'Could not verify Apple credential' })
  }
})

// Mini App sign-in. Telegram's own browser opens the site from the bot —
// the "Open Wivoza" menu button, or a button under a takeaway — and hands
// the page a blob signed with the bot token (see lib/telegramWebApp.ts).
// That chat was tied to one Wivoza account when the teacher connected it
// from Profile, so a blob that verifies is enough to sign them in without a
// password. Opening the app from the chat is the whole point: a takeaway
// that says "it's saved in Wivoza" is a dead end on a phone otherwise.
authRouter.post('/telegram-webapp', async (req, res) => {
  const { initData } = req.body ?? {}
  if (typeof initData !== 'string') {
    res.status(400).json({ error: 'initData is required' })
    return
  }

  const ip = req.ip ?? 'unknown'
  if (!checkLoginRateLimit(`telegram-webapp:${ip}`)) {
    res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' })
    return
  }

  const identity = verifyWebAppInitData(initData)
  if (!identity) {
    res.status(401).json({ error: 'Telegram could not confirm who you are. Close this page and open it again from the chat.' })
    return
  }

  let user = await prisma.user.findUnique({
    where: { telegramChatId: identity.telegramUserId },
    omit: SAFE_USER_OMIT,
    include: USER_INCLUDE_ORG,
  })
  // A real Telegram user, but no Wivoza account has claimed that chat (they
  // unlinked, or the bot's menu button outlived the connection). 404 rather
  // than 401 so the client can fall through to the ordinary sign-in page
  // instead of looking broken.
  if (!user) {
    res.status(404).json({ error: 'This Telegram chat is not connected to a Wivoza account yet. Sign in below, then tap "Connect Telegram" in Profile.' })
    return
  }
  if (user.suspendedAt) {
    res.status(403).json({ error: 'This account has been suspended. Contact your administrator.' })
    return
  }

  // The same role refresh every other sign-in does, so a teacher who became
  // a school admin since their last sign-in doesn't land here as a teacher.
  const { role, organizationId } = await resolveSignInRole(user.email, ADMIN_EMAILS.has(user.email), user)
  if (role !== user.role || (organizationId && organizationId !== user.organizationId)) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { role, organizationId },
      omit: SAFE_USER_OMIT,
      include: USER_INCLUDE_ORG,
    })
  }

  const token = signSession({ userId: user.id, role: user.role })
  res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS)
  res.json({ ...(await withPlusAccess(user)), token })
})

authRouter.post('/signup', async (req, res) => {
  const { email, password, name, termsAccepted, ageConfirmed, joinCode } = req.body ?? {}

  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' })
    return
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` })
    return
  }
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Name is required.' })
    return
  }
  if (termsAccepted !== true) {
    res.status(400).json({ error: 'You must accept the terms to create an account.' })
    return
  }
  if (ageConfirmed !== true) {
    res.status(400).json({ error: 'You must confirm you are at least 13 years old to create an account.' })
    return
  }

  const ip = req.ip ?? 'unknown'
  if (!checkLoginRateLimit(`signup:${ip}`)) {
    res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' })
    return
  }

  const normalizedEmail = email.toLowerCase()
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } })
  if (existing) {
    res.status(409).json({
      error: existing.passwordHash
        ? 'An account with this email already exists. Log in instead.'
        : 'This email is already registered with Google sign-in — log in with Google instead.',
    })
    return
  }

  const admitted = await admitNewAccount(normalizedEmail, ADMIN_EMAILS.has(normalizedEmail), joinCode)
  if ('error' in admitted) {
    res.status(403).json({ error: admitted.error, codeRequired: true })
    return
  }
  const { role, organizationId } = admitted
  const passwordHash = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS)

  const user = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      name: name.trim(),
      role,
      organizationId,
      termsAcceptedAt: new Date(),
      ageConfirmedAt: new Date(),
    },
    omit: SAFE_USER_OMIT,
    include: USER_INCLUDE_ORG,
  })

  const token = signSession({ userId: user.id, role: user.role })
  res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS)
  res.status(201).json({ ...user, token })
})

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {}
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'email and password are required' })
    return
  }

  const ip = req.ip ?? 'unknown'
  if (!checkLoginRateLimit(`login:${ip}:${email.toLowerCase()}`)) {
    res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' })
    return
  }

  let user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: USER_INCLUDE_ORG })
  // Same generic message whether the account doesn't exist, has no password
  // (Google-only), or the password is wrong — never leak which case fired.
  if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    res.status(401).json({ error: GENERIC_LOGIN_ERROR })
    return
  }
  if (user.suspendedAt) {
    res.status(403).json({ error: 'This account has been suspended. Contact your administrator.' })
    return
  }

  const { role, organizationId } = await resolveSignInRole(user.email, ADMIN_EMAILS.has(user.email), user)
  if (role !== user.role || (organizationId && organizationId !== user.organizationId)) {
    user = await prisma.user.update({ where: { id: user.id }, data: { role, organizationId }, include: USER_INCLUDE_ORG })
  }

  const token = signSession({ userId: user.id, role: user.role })
  res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS)
  const { passwordHash: _passwordHash, ...safeUser } = user
  res.json({ ...safeUser, token })
})

// "Forgot password": always answers the same way, whether or not the email
// belongs to an account — otherwise this endpoint becomes a way to find out
// who has one. The token is emailed; only its hash is stored.
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000

function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

authRouter.post('/forgot-password', async (req, res) => {
  const { email } = req.body ?? {}
  if (typeof email !== 'string' || !email.includes('@')) {
    res.status(400).json({ error: 'email is required' })
    return
  }

  const ip = req.ip ?? 'unknown'
  if (!checkLoginRateLimit(`forgot:${ip}`)) {
    res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' })
    return
  }
  // Answered before the email is sent: the reply must not take longer for an
  // address that exists than for one that doesn't.
  res.json({ ok: true })

  try {
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, email: true, passwordHash: true, suspendedAt: true },
    })
    if (!user || user.suspendedAt) return
    if (!user.passwordHash) {
      await sendNoPasswordEmail(user.email)
      return
    }

    const token = randomBytes(32).toString('base64url')
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetTokenHash: hashResetToken(token),
        passwordResetExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    })
    await sendPasswordResetEmail(user.email, token)
  } catch (error) {
    console.error('[auth] password reset request failed:', error)
  }
})

// Sets the new password and signs the teacher in, so they don't have to type
// what they just chose a second time. The token is single-use.
authRouter.post('/reset-password', async (req, res) => {
  const { token, password } = req.body ?? {}
  if (typeof token !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'token and password are required' })
    return
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' })
    return
  }

  const ip = req.ip ?? 'unknown'
  if (!checkLoginRateLimit(`reset:${ip}`)) {
    res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' })
    return
  }

  const user = await prisma.user.findFirst({
    where: { passwordResetTokenHash: hashResetToken(token), passwordResetExpiresAt: { gt: new Date() } },
    select: { id: true, suspendedAt: true },
  })
  if (!user || user.suspendedAt) {
    res.status(400).json({ error: 'That reset link has expired or was already used. Ask for a new one.' })
    return
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(password, PASSWORD_SALT_ROUNDS),
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    },
    omit: SAFE_USER_OMIT,
    include: USER_INCLUDE_ORG,
  })

  const sessionToken = signSession({ userId: updated.id, role: updated.role })
  res.cookie(SESSION_COOKIE, sessionToken, COOKIE_OPTIONS)
  res.json({ ...updated, token: sessionToken })
})

// A one-minute token for opening the live-transcription socket, and where to
// open it.
//
// Both halves exist because of the proxy in front of the website. It does
// not forward cookies on an upgrade, which is what the token is for; and
// although it completes the handshake, it then drops the connection instead
// of carrying frames — the server logs a successful upgrade and an open
// Deepgram stream while the browser reports the socket as failed. So the
// browser is told to bypass the website and talk to this API directly,
// which the token makes possible: no cookie, so no need to be same-origin.
//
// RENDER_EXTERNAL_URL is set by Render on every service. Locally neither is
// set, no url is sent, and the client stays same-origin, where Vite's dev
// proxy does forward WebSockets properly.
authRouter.post('/ws-token', requireAuth, (req, res) => {
  const origin = process.env.PUBLIC_API_URL ?? process.env.RENDER_EXTERNAL_URL
  res.json({
    token: signWsToken({ userId: req.user!.userId, role: req.user!.role }),
    url: origin ? `${origin.replace(/\/$/, '')}/api/stt/live` : null,
  })
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    omit: SAFE_USER_OMIT,
    include: USER_INCLUDE_ORG,
  })
  if (!user) {
    res.status(401).json({ error: 'Not signed in' })
    return
  }
  // How many teachers this person supervises, so the app knows to show the
  // "Shared with me" page for Self Evaluations (routes/selfEvalShares.ts).
  const supervisesCount = await prisma.user.count({ where: { supervisorId: user.id } })
  // Observations a supervisor has sent this teacher, so the app shows their
  // Observations page only when there is something on it (routes/observations.ts).
  const observationsReceived = await prisma.observation.count({ where: { teacherId: user.id, sentAt: { not: null } } })
  const planReviewsReceived = await prisma.lessonPlanReview.count({ where: { teacherId: user.id, sentAt: { not: null } } })
  const walkthroughsReceived = await prisma.walkthrough.count({ where: { teacherId: user.id, sentAt: { not: null } } })
  res.json({ ...(await withPlusAccess(user)), supervisesCount, observationsReceived, planReviewsReceived, walkthroughsReceived })
})

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS)
  res.json({ status: 'ok' })
})
