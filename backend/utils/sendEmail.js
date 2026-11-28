// utils/sendEmail.js
// Sends the system's emails (codes, notices).
//   1. Brevo's transactional email API (HTTPS, works from serverless hosts) when BREVO_API_KEY is set:
//        BREVO_API_KEY    the API key from Brevo (SMTP & API → API keys)
//        MAIL_FROM_EMAIL  the sender address verified in Brevo (Senders) — e.g. the SK's Gmail
//        MAIL_FROM_NAME   optional, the name members see (default "e-SK Manage")
//        MAIL_REPLY_TO    optional, where replies go
//      Brevo rewrites a free address (gmail.com) to one of its own domains when sending; the name
//      stays. A custom domain authenticated in Brevo removes that (no code change needed).
//   2. The Gmail API (HTTPS, works from serverless hosts; sends from the SK's own Gmail) when
//      these are set (from Google Cloud Console + the OAuth Playground, scope gmail.send):
//        GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN
//        GMAIL_SENDER     the Gmail address that gave the permission (falls back to EMAIL_USER)
//      The Google Cloud consent screen must be "In production", or the refresh token stops
//      working after 7 days.
//   3. Gmail's mail server (Nodemailer) with EMAIL_USER + EMAIL_PASS (an app password): the old
//      way, kept as the last fallback. Remove those two variables once 1 or 2 is confirmed working.

const nodemailer = require('nodemailer')

const TESTING = process.env.NODE_ENV === 'test' || !!process.env.JEST_WORKER_ID
const brevoReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL)
const gmailApiSender = () => process.env.GMAIL_SENDER || process.env.EMAIL_USER
const gmailApiReady = () => !!(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN && gmailApiSender())
const gmailReady = () => !!(process.env.EMAIL_USER && process.env.EMAIL_PASS)

// Gmail: one pooled connection, opened only when Gmail is configured
let transporter = null
const gmail = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true, pool: true, maxConnections: 3,
      connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 30000,
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    })
  }
  return transporter
}

if (!TESTING) {
  if (brevoReady()) console.log('[email] sending through Brevo' + (gmailApiReady() || gmailReady() ? ' (Gmail as fallback)' : ''))
  else if (gmailApiReady()) console.log('[email] sending through the Gmail API' + (gmailReady() ? ' (Gmail mail server as fallback)' : ''))
  else if (gmailReady()) {
    const t0 = Date.now()
    gmail().verify()
      .then(() => console.log(`[email] Gmail connection ready (${Date.now() - t0} ms)`))
      .catch((err) => console.error('[email] Gmail connection failed:', err.code || '', err.message))
  } else console.error('[email] no email service set up: add BREVO_API_KEY and MAIL_FROM_EMAIL')
}

// One email through Brevo's API. Throws with Brevo's message on failure (e.g. 401 bad key,
// 400 sender not verified, 429 daily limit reached).
const sendBrevo = async ({ to, subject, html }) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: process.env.MAIL_FROM_NAME || 'e-SK Manage', email: process.env.MAIL_FROM_EMAIL },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        ...(process.env.MAIL_REPLY_TO ? { replyTo: { email: process.env.MAIL_REPLY_TO } } : {}),
      }),
      signal: ctrl.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = new Error(`Brevo ${res.status}: ${data.message || data.code || 'send failed'}`)
      err.status = res.status
      throw err
    }
    return { messageId: data.messageId, via: 'brevo' }
  } finally { clearTimeout(timer) }
}

// fetch with a time limit, so a stuck request fails instead of hanging the sign-up
const fetchWithin = async (url, opts, ms = 15000) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try { return await fetch(url, { ...opts, signal: ctrl.signal }) } finally { clearTimeout(timer) }
}

// Gmail API: trade the long-lived refresh token for a short access token (kept until a minute
// before it expires), then send the message as one HTTPS request.
let gmailToken = null // { value, until }
const gmailAccessToken = async () => {
  if (gmailToken && Date.now() < gmailToken.until) return gmailToken.value
  const res = await fetchWithin('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID,
      client_secret: process.env.GMAIL_CLIENT_SECRET,
      refresh_token: process.env.GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }).toString(),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    // invalid_grant = the refresh token was revoked or expired (consent screen still in "Testing"?)
    const err = new Error(`Gmail API sign-in ${res.status}: ${data.error_description || data.error || 'failed'}`)
    err.status = res.status
    throw err
  }
  gmailToken = { value: data.access_token, until: Date.now() + Math.max(0, (data.expires_in || 3600) - 60) * 1000 }
  return gmailToken.value
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64')
const header = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`) // non-ASCII names/subjects
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n')

// A plain-text + HTML email in MIME form, as the Gmail API expects it
const mime = ({ from, to, subject, html, text, replyTo }) => {
  const boundary = `esk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  return [
    `From: ${from}`,
    `To: ${to}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `Subject: ${header(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(text || '')),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(html || '')),
    `--${boundary}--`,
    '',
  ].join('\r\n')
}

const sendGmailApi = async (mail, retried = false) => {
  const token = await gmailAccessToken()
  const name = (process.env.MAIL_FROM_NAME || 'e-SK Manage').replace(/["\\]/g, '')
  const raw = Buffer.from(mime({
    ...mail,
    from: `${header(`"${name}"`)} <${gmailApiSender()}>`,
    replyTo: process.env.MAIL_REPLY_TO,
  }), 'utf8').toString('base64url')
  const res = await fetchWithin('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ raw }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !retried) { gmailToken = null; return sendGmailApi(mail, true) } // token expired early
  if (!res.ok) {
    const err = new Error(`Gmail API ${res.status}: ${data.error?.message || 'send failed'}`)
    err.status = res.status
    throw err
  }
  return { messageId: data.id, via: 'gmail-api' }
}

const sendGmail = async ({ to, subject, html, text }) => {
  const info = await gmail().sendMail({ from: `"${process.env.MAIL_FROM_NAME || 'e-SK Manage'}" <${process.env.EMAIL_USER}>`, to, subject, html, text })
  return { messageId: info.messageId, via: 'gmail' }
}

// How long emailed codes stay valid (verification, password reset)
const CODE_MINUTES = 15

// Plain-text copy of an HTML body (sent alongside it — better delivery, readable previews)
const toText = (html) => html
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h1|h2|li)>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim()

// User-supplied text (names, addresses) must never be interpreted as HTML.
const esc = (v = '') => String(v).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))

// Shared branded, mobile-friendly layout. `body` is trusted HTML built below.
const layout = (body) => `
  <div style="max-width:480px;margin:0 auto;font-family:'Segoe UI',Arial,sans-serif;background:#F4F6FB;padding:24px;border-radius:16px">
    <div style="text-align:center;padding:24px 0">
      <div style="display:inline-block;background:#0F2740;color:#fff;font-size:22px;font-weight:800;width:56px;height:56px;line-height:56px;border-radius:14px">SK</div>
      <h1 style="font-size:20px;color:#0F2740;margin:16px 0 4px">Sangguniang Kabataan</h1>
      <p style="font-size:13px;color:#64748B;margin:0">Barangay Tawiran, Sta. Cruz, Marinduque</p>
    </div>
    <div style="background:#fff;border-radius:16px;padding:28px 24px;text-align:center">${body}</div>
    <p style="text-align:center;font-size:11.5px;color:#94A3B8;margin:20px 0 0">e-SK Manage · Sangguniang Kabataan ng Barangay Tawiran</p>
  </div>`

const codeBlock = (code) =>
  `<div style="font-size:38px;font-weight:800;letter-spacing:10px;color:#1D4ED8;background:#EFF4FF;border-radius:12px;padding:18px 0;margin:0 0 22px">${esc(code)}</div>`

const p = (text, style = 'font-size:14px;color:#64748B;line-height:1.6;margin:0 0 22px') =>
  `<p style="${style}">${text}</p>`
const greeting = (firstName) => p(`Hi ${esc(firstName)},`, 'font-size:15px;color:#0F2740;margin:0 0 6px')
const footnote = (text) => p(text, 'font-size:12.5px;color:#94A3B8;line-height:1.6;margin:0')

const SERVICES = [
  { name: 'Brevo', ready: brevoReady, send: sendBrevo },
  { name: 'the Gmail API', ready: gmailApiReady, send: sendGmailApi },
  { name: 'the Gmail mail server', ready: gmailReady, send: sendGmail },
]

// Sends one email through the first service that is set up, trying the next one if it fails.
// Logs which service accepted it and how long it took (the code in the subject is masked), so a
// slow or missing code can be traced.
const send = async (to, subject, body) => {
  const t0 = Date.now()
  const mail = { to, subject, html: layout(body), text: `${toText(body)}\n\n— e-SK Manage · Sangguniang Kabataan ng Barangay Tawiran` }
  const label = subject.replace(/^\d{4,8}/, '••••••')
  const ready = SERVICES.filter((s) => s.ready())
  if (!ready.length) throw new Error('No email service is set up (Brevo, the Gmail API, or the Gmail mail server).')
  let lastErr
  for (const s of ready) {
    try {
      const info = await s.send(mail)
      if (!TESTING) console.log(`[email] "${label}" accepted by ${s.name} in ${Date.now() - t0} ms`)
      return info
    } catch (err) {
      lastErr = err
      if (!TESTING) console.error(`[email] ${s.name} failed (${err.message})`)
    }
  }
  throw lastErr
}

// Account verification code (registration)
const sendVerificationEmail = (to, firstName, code) => send(
  to,
  `${code} is your e-SK Manage verification code`,
  greeting(firstName)
    + p('Use this code to verify your email and finish creating your account:')
    + codeBlock(code)
    + footnote(`This code expires in ${CODE_MINUTES} minutes. If you asked for it more than once, every email has the same code.<br/>If you didn't request this, you can ignore this email.`),
)

// Password-reset code
const sendResetEmail = (to, firstName, code) => send(
  to,
  `${code} is your e-SK Manage password reset code`,
  greeting(firstName)
    + p('We got a request to reset your password. Enter this code to set a new one:')
    + codeBlock(code)
    + footnote(`This code expires in ${CODE_MINUTES} minutes.<br/>If you didn't request this, you can safely ignore this email — your password won't change.`),
)

// Code sent to the NEW address when a user changes their email
const sendEmailChangeCode = (to, firstName, code) => send(
  to,
  `${code} is your code to confirm your new email`,
  greeting(firstName)
    + p('You asked to use this address for your e-SK Manage account. Enter this code to confirm it:')
    + codeBlock(code)
    + footnote("This code expires in 10 minutes.<br/>If you didn't request this, ignore this email — nothing will change."),
)

// Notice sent to the OLD address after the change is confirmed
const sendEmailChangedNotice = (to, firstName, newEmail) => send(
  to,
  'Your e-SK Manage email address was changed',
  greeting(firstName)
    + p(`The email address on your e-SK Manage account was changed to <b>${esc(newEmail)}</b>. Use the new address to sign in from now on.`)
    + footnote("If you didn't make this change, contact your SK Chairperson right away."),
)

// Public address of the web app, for links in emails.
const APP_URL = (process.env.CLIENT_URL || 'https://e-sk-manage.vercel.app').replace(/\/+$/, '')

const button = (label, path) =>
  `<a href="${esc(APP_URL + path)}" style="display:inline-block;background:#1D4ED8;color:#fff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;margin:0 0 22px">${esc(label)}</a>`

// Sent when the SK Chairperson verifies a kabataan's residency
const sendResidencyVerifiedEmail = (to, firstName, releasedPoints = 0) => send(
  to,
  'Your e-SK Manage account is now verified',
  greeting(firstName)
    + p('Good news! The SK Chairperson has reviewed your ID and verified you as a resident of Barangay Tawiran. Your account is now fully verified.')
    + (releasedPoints ? p(`The <strong>${releasedPoints} points</strong> you earned from events you checked in to while waiting have been added to your account.`) : '')
    + button('Open e-SK Manage', '/kabataan')
    + footnote('You can now join SK activities, earn points, and redeem rewards.'),
)

// Sent when a previous verification is removed
const sendResidencyRemovedEmail = (to, firstName) => send(
  to,
  'Your e-SK Manage residency verification was removed',
  greeting(firstName)
    + p('The SK Chairperson removed the residency verification on your account. Please check that your ID in your profile is clear and up to date.')
    + button('Review my profile', '/kabataan/profile?tab=residency')
    + footnote('If you think this is a mistake, contact your SK Chairperson.'),
)

module.exports = {
  CODE_MINUTES, send,
  sendVerificationEmail, sendResetEmail, sendEmailChangeCode, sendEmailChangedNotice,
  sendResidencyVerifiedEmail, sendResidencyRemovedEmail,
}
