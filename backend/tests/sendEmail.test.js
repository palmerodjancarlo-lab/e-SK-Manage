// Test: emails go through Brevo's API when it is set up, with Gmail only as the fallback while
// switching (audit F-32: codes from Gmail SMTP on a serverless host). No real email is sent:
// Brevo is a fake `fetch`, Gmail a fake Nodemailer.
const mockSendMail = jest.fn().mockResolvedValue({ messageId: 'gmail-1' })
jest.mock('nodemailer', () => ({ createTransport: jest.fn(() => ({ sendMail: mockSendMail, verify: jest.fn().mockResolvedValue(true) })) }))

const ENV = { ...process.env }
const load = () => { jest.resetModules(); return require('../utils/sendEmail') }
const brevoReply = (status, body) => jest.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body })

beforeEach(() => {
  mockSendMail.mockClear()
  process.env = { ...ENV }
  delete process.env.BREVO_API_KEY; delete process.env.MAIL_FROM_EMAIL; delete process.env.MAIL_FROM_NAME; delete process.env.MAIL_REPLY_TO
  delete process.env.EMAIL_USER; delete process.env.EMAIL_PASS
  delete process.env.GMAIL_CLIENT_ID; delete process.env.GMAIL_CLIENT_SECRET; delete process.env.GMAIL_REFRESH_TOKEN; delete process.env.GMAIL_SENDER
})
afterAll(() => { process.env = ENV; delete global.fetch })

test('with Brevo set up, the code goes through Brevo’s API with the verified sender', async () => {
  Object.assign(process.env, { BREVO_API_KEY: 'test-key', MAIL_FROM_EMAIL: 'sk.tawiran@gmail.com', MAIL_FROM_NAME: 'SK Barangay Tawiran' })
  global.fetch = brevoReply(201, { messageId: '<abc@brevo>' })
  const { sendVerificationEmail } = load()
  const info = await sendVerificationEmail('juan@example.com', 'Juan', '482913')
  expect(info).toEqual({ messageId: '<abc@brevo>', via: 'brevo' })
  const [url, req] = global.fetch.mock.calls[0]
  expect(url).toBe('https://api.brevo.com/v3/smtp/email')
  expect(req.method).toBe('POST')
  expect(req.headers['api-key']).toBe('test-key')
  const body = JSON.parse(req.body)
  expect(body.sender).toEqual({ name: 'SK Barangay Tawiran', email: 'sk.tawiran@gmail.com' })
  expect(body.to).toEqual([{ email: 'juan@example.com' }])
  expect(body.subject).toBe('482913 is your e-SK Manage verification code')
  expect(body.htmlContent).toContain('482913')
  expect(body).not.toHaveProperty('replyTo')
  expect(mockSendMail).not.toHaveBeenCalled()
})

test('a member’s name is escaped in the email', async () => {
  Object.assign(process.env, { BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'a@gmail.com' })
  global.fetch = brevoReply(201, { messageId: 'm' })
  const { sendVerificationEmail } = load()
  await sendVerificationEmail('x@example.com', '<script>x</script>', '111111')
  expect(JSON.parse(global.fetch.mock.calls[0][1].body).htmlContent).not.toContain('<script>')
})

test('if Brevo refuses (e.g. daily limit) and Gmail is still set up, Gmail sends it', async () => {
  Object.assign(process.env, { BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'a@gmail.com', EMAIL_USER: 'a@gmail.com', EMAIL_PASS: 'app-pass' })
  global.fetch = brevoReply(429, { message: 'Too many requests' })
  const { sendResetEmail } = load()
  const info = await sendResetEmail('juan@example.com', 'Juan', '123456')
  expect(info.via).toBe('gmail')
  expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'juan@example.com', subject: '123456 is your e-SK Manage password reset code' }))
})

test('if Brevo fails and there is no Gmail, the error says what Brevo answered', async () => {
  Object.assign(process.env, { BREVO_API_KEY: 'bad', MAIL_FROM_EMAIL: 'a@gmail.com' })
  global.fetch = brevoReply(401, { code: 'unauthorized', message: 'Key not found' })
  const { sendVerificationEmail } = load()
  await expect(sendVerificationEmail('x@example.com', 'X', '000000')).rejects.toThrow('Brevo 401: Key not found')
})

test('without Brevo, Gmail is used as before', async () => {
  Object.assign(process.env, { EMAIL_USER: 'a@gmail.com', EMAIL_PASS: 'app-pass' })
  global.fetch = jest.fn()
  const { sendVerificationEmail } = load()
  expect((await sendVerificationEmail('x@example.com', 'X', '222222')).via).toBe('gmail')
  expect(global.fetch).not.toHaveBeenCalled()
})

test('with no email service set up, sending fails clearly', async () => {
  const { sendVerificationEmail } = load()
  await expect(sendVerificationEmail('x@example.com', 'X', '333333')).rejects.toThrow(/No email service is set up/)
})

// ── Gmail API ──
const GAPI = { GMAIL_CLIENT_ID: 'cid', GMAIL_CLIENT_SECRET: 'csecret', GMAIL_REFRESH_TOKEN: 'rtoken', GMAIL_SENDER: 'sk.tawiran@gmail.com' }
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
const googleFetch = (sendStatus = 200) => jest.fn(async (url) => (
  url.includes('oauth2') ? reply(200, { access_token: 'at-1', expires_in: 3599 })
    : sendStatus < 300 ? reply(sendStatus, { id: 'g-msg-1' }) : reply(sendStatus, { error: { message: 'Daily sending limit exceeded' } })
))
const decode = (raw) => Buffer.from(raw, 'base64url').toString('utf8')

test('with the Gmail API set up, the code goes out as one HTTPS request from the SK Gmail', async () => {
  Object.assign(process.env, GAPI, { MAIL_FROM_NAME: 'SK Barangay Tawiran' })
  global.fetch = googleFetch()
  const { sendVerificationEmail } = load()
  const info = await sendVerificationEmail('juan@example.com', 'Juan', '482913')
  expect(info).toEqual({ messageId: 'g-msg-1', via: 'gmail-api' })
  const [tokUrl, tokReq] = global.fetch.mock.calls[0]
  expect(tokUrl).toBe('https://oauth2.googleapis.com/token')
  const form = new URLSearchParams(tokReq.body)
  expect(form.get('grant_type')).toBe('refresh_token')
  expect(form.get('refresh_token')).toBe('rtoken')
  const [sendUrl, sendReq] = global.fetch.mock.calls[1]
  expect(sendUrl).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send')
  expect(sendReq.headers.authorization).toBe('Bearer at-1')
  const msg = decode(JSON.parse(sendReq.body).raw)
  expect(msg).toContain('From: "SK Barangay Tawiran" <sk.tawiran@gmail.com>')
  expect(msg).toContain('To: juan@example.com')
  expect(msg).toContain('Subject: 482913 is your e-SK Manage verification code')
  expect(msg).toContain('multipart/alternative')
  const parts = [...msg.matchAll(/base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/g)]
    .map((m) => Buffer.from(m[1].replace(/\r\n/g, ''), 'base64').toString('utf8'))
  expect(parts).toHaveLength(2)
  expect(parts[0]).toContain('482913') // plain text
  expect(parts[1]).toContain('482913') // html
  expect(mockSendMail).not.toHaveBeenCalled()
})

test('the Gmail API sign-in is reused for the next email', async () => {
  Object.assign(process.env, GAPI)
  global.fetch = googleFetch()
  const { sendVerificationEmail, sendResetEmail } = load()
  await sendVerificationEmail('a@example.com', 'A', '111111')
  await sendResetEmail('b@example.com', 'B', '222222')
  expect(global.fetch.mock.calls.filter(([u]) => u.includes('oauth2'))).toHaveLength(1)
  expect(global.fetch).toHaveBeenCalledTimes(3)
})

test('a sender name with non-English letters is encoded so it shows correctly', async () => {
  Object.assign(process.env, GAPI, { MAIL_FROM_NAME: 'SK Barangay Tawiran – Sta. Cruz' })
  global.fetch = googleFetch()
  const { sendEmailChangedNotice } = load()
  await sendEmailChangedNotice('x@example.com', 'Niño', 'new@example.com')
  const msg = decode(JSON.parse(global.fetch.mock.calls[1][1].body).raw)
  expect(msg).toMatch(/^From: =\?UTF-8\?B\?/m)
  expect(/^[\x00-\x7f]*$/.test(msg)).toBe(true) // the raw message itself is plain ASCII
})

test('a revoked Gmail permission gives a clear error', async () => {
  Object.assign(process.env, GAPI)
  global.fetch = jest.fn(async () => reply(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }))
  const { sendVerificationEmail } = load()
  await expect(sendVerificationEmail('x@example.com', 'X', '000000')).rejects.toThrow('Gmail API sign-in 400: Token has been expired or revoked.')
})

test('if the Gmail API fails and the Gmail mail server is still set up, that sends it', async () => {
  Object.assign(process.env, GAPI, { EMAIL_USER: 'a@gmail.com', EMAIL_PASS: 'app-pass' })
  global.fetch = googleFetch(429)
  const { sendVerificationEmail } = load()
  expect((await sendVerificationEmail('x@example.com', 'X', '333333')).via).toBe('gmail')
  expect(mockSendMail).toHaveBeenCalledTimes(1)
})

test('Brevo comes first, then the Gmail API', async () => {
  Object.assign(process.env, GAPI, { BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'a@gmail.com' })
  global.fetch = jest.fn(async (url) => (url.includes('brevo') ? reply(401, { message: 'Key not found' })
    : url.includes('oauth2') ? reply(200, { access_token: 'at', expires_in: 3599 }) : reply(200, { id: 'g2' })))
  const { sendVerificationEmail } = load()
  expect((await sendVerificationEmail('x@example.com', 'X', '444444')).via).toBe('gmail-api')
  expect(global.fetch.mock.calls[0][0]).toContain('brevo')
})
