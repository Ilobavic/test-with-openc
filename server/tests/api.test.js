/** @vitest-environment node */
import { execSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-1234567890'

// API tests need PostgreSQL. Locally run:
//   node scripts/with-postgres.mjs -- npx vitest run --config vitest.server.config.js
// Without a Postgres DATABASE_URL the suite is skipped.
const hasPostgres = Boolean(process.env.DATABASE_URL?.startsWith('postgres'))

if (hasPostgres) {
  execSync('npx prisma db push --skip-generate --force-reset', {
    cwd: process.cwd(),
    stdio: 'pipe',
    env: process.env,
  })
} else {
  console.warn('[api tests] Skipped: set a PostgreSQL DATABASE_URL (npm run test:api) to run them.')
}

const { createApp } = await import('../app.js')
const { prisma } = await import('../lib/prisma.js')

const app = createApp()
function auth(token) { return { Authorization: 'Bearer ' + token } }

describe.skipIf(!hasPostgres)('NEXUS API', () => {
  let token
  let user
  let workspaceId
  let projectId
  let taskId
  let conversationId
  let memberToken
  let memberId

  afterAll(async () => { await prisma.$disconnect() })

  it('registers a user and creates a workspace', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Test Owner', email: 'owner@test.com', password: 'Pass1234!', workspaceName: 'Test WS' })
    expect(res.status).toBe(201)
    expect(res.body.token).toBeTruthy()
    expect(res.body.user.email).toBe('owner@test.com')
    expect(res.body.workspaces[0].name).toBe('Test WS')
    token = res.body.token
    user = res.body.user
    workspaceId = res.body.workspaces[0].id
  })

  it('rejects duplicate registration', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Xi', email: 'owner@test.com', password: 'Pass1234!' })
    expect(res.status).toBe(409)
  })

  it('logs in', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'owner@test.com', password: 'Pass1234!' })
    expect(res.status).toBe(200)
    expect(res.body.token).toBeTruthy()
  })

  it('rejects bad login', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'owner@test.com', password: 'wrongpass1' })
    expect(res.status).toBe(401)
  })

  it('returns current user', async () => {
    const res = await request(app).get('/api/auth/me').set(auth(token))
    expect(res.status).toBe(200)
    expect(res.body.user.id).toBe(user.id)
    expect(res.body.workspaces.length).toBeGreaterThan(0)
  })

  it('creates a project', async () => {
    const res = await request(app)
      .post('/api/workspaces/' + workspaceId + '/projects')
      .set(auth(token))
      .send({ name: 'Launch', description: 'Ship it', status: 'ACTIVE', priority: 'HIGH', color: 'indigo' })
    expect(res.status).toBe(201)
    expect(res.body.project.name).toBe('Launch')
    projectId = res.body.project.id
  })

  it('lists projects', async () => {
    const res = await request(app).get('/api/workspaces/' + workspaceId + '/projects').set(auth(token))
    expect(res.status).toBe(200)
    expect(res.body.items.some((p) => p.id === projectId)).toBe(true)
  })

  it('creates a task', async () => {
    const res = await request(app)
      .post('/api/workspaces/' + workspaceId + '/tasks')
      .set(auth(token))
      .send({ projectId, title: 'First task', status: 'TODO', priority: 'MEDIUM', description: 'Do the thing' })
    expect(res.status).toBe(201)
    expect(res.body.task.title).toBe('First task')
    taskId = res.body.task.id
  })

  it('updates task status', async () => {
    const res = await request(app)
      .patch('/api/workspaces/' + workspaceId + '/tasks/' + taskId + '/status')
      .set(auth(token))
      .send({ status: 'IN_PROGRESS' })
    expect(res.status).toBe(200)
    expect(res.body.task.status).toBe('IN_PROGRESS')
  })

  it('adds a comment', async () => {
    const res = await request(app)
      .post('/api/workspaces/' + workspaceId + '/tasks/' + taskId + '/comments')
      .set(auth(token))
      .send({ body: 'Looks good' })
    expect(res.status).toBe(201)
    expect(res.body.comment.body).toBe('Looks good')
  })

  it('returns dashboard stats', async () => {
    const res = await request(app).get('/api/workspaces/' + workspaceId + '/dashboard').set(auth(token))
    expect(res.status).toBe(200)
    expect(res.body.stats.totalProjects).toBeGreaterThan(0)
    expect(res.body.stats.totalTasks).toBeGreaterThan(0)
  })

  it('invites/registers a second member and allows messaging', async () => {
    const reg = await request(app).post('/api/auth/register').send({ name: 'Member Two', email: 'member@test.com', password: 'Pass1234!', workspaceName: 'Other' })
    expect(reg.status).toBe(201)
    memberToken = reg.body.token
    memberId = reg.body.user.id

    const invite = await request(app)
      .post('/api/workspaces/' + workspaceId + '/team/invite')
      .set(auth(token))
      .send({ email: 'member@test.com', role: 'MEMBER' })
    expect(invite.status).toBe(201)

    const conv = await request(app)
      .post('/api/workspaces/' + workspaceId + '/messages')
      .set(auth(token))
      .send({ memberIds: [memberId] })
    expect(conv.status).toBe(201)
    conversationId = conv.body.conversation.id

    const msg = await request(app)
      .post('/api/workspaces/' + workspaceId + '/messages/' + conversationId + '/messages')
      .set(auth(token))
      .send({ body: 'Hello there' })
    expect(msg.status).toBe(201)

    const list = await request(app).get('/api/workspaces/' + workspaceId + '/messages/' + conversationId).set(auth(memberToken))
    expect(list.status).toBe(200)
    expect(list.body.messages.some((m) => m.body === 'Hello there')).toBe(true)
  })

  it('search returns results', async () => {
    const res = await request(app).get('/api/workspaces/' + workspaceId + '/search?q=First').set(auth(token))
    expect(res.status).toBe(200)
    const all = [...(res.body.projects || []), ...(res.body.tasks || []), ...(res.body.members || []), ...(res.body.files || []), ...(res.body.events || [])]
    expect(all.some((r) => (r.title || r.name) === 'First task')).toBe(true)
  })

  it('notifications endpoint works', async () => {
    const res = await request(app).get('/api/notifications').set(auth(memberToken))
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.items)).toBe(true)
  })
})
