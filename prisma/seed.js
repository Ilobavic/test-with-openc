import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const prisma = new PrismaClient()
const DAY = 86400000
const HOUR = 3600000
const now = new Date()

/** Deterministic PRNG so seeded data is varied but reproducible. */
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(20240718)

function days(offset, hour = 10, minute = 0) {
  const d = new Date(now.getTime() + offset * DAY)
  d.setHours(hour, minute, 0, 0)
  return d
}
function hoursAgo(h) {
  return new Date(now.getTime() - h * HOUR)
}

const USERS = [
  { key: 'alex', name: 'Alex Morgan', email: 'demo@nexus.app', title: 'Head of Product', bio: 'Product lead focused on calm, fast, well-designed tools for teams.' },
  { key: 'maya', name: 'Maya Chen', email: 'maya@nexus.app', title: 'Design Lead', bio: 'Design systems, interaction design and everything in between.' },
  { key: 'jordan', name: 'Jordan Blake', email: 'jordan@nexus.app', title: 'Engineering Manager', bio: 'Ships reliable software with small, focused teams.' },
  { key: 'priya', name: 'Priya Nair', email: 'priya@nexus.app', title: 'Frontend Engineer', bio: 'React, accessibility and performance.' },
  { key: 'sam', name: 'Sam Okafor', email: 'sam@nexus.app', title: 'QA Engineer', bio: 'Breaks things so customers never have to.' },
]
const PASSWORD = 'Demo1234!'

async function reset() {
  await prisma.taskDependency.deleteMany()
  await prisma.taskLabel.deleteMany()
  await prisma.taskComment.deleteMany()
  await prisma.message.deleteMany()
  await prisma.conversationMember.deleteMany()
  await prisma.conversation.deleteMany()
  await prisma.task.deleteMany()
  await prisma.calendarEvent.deleteMany()
  await prisma.uploadedFile.deleteMany()
  await prisma.projectMember.deleteMany()
  await prisma.project.deleteMany()
  await prisma.activityLog.deleteMany()
  await prisma.notification.deleteMany()
  await prisma.passwordResetToken.deleteMany()
  await prisma.workspaceMember.deleteMany()
  await prisma.workspace.deleteMany()
  await prisma.user.deleteMany()
}

const LABEL_COLORS = { frontend: 'blue', backend: 'violet', design: 'rose', bug: 'amber', research: 'cyan', docs: 'slate', api: 'indigo', ux: 'rose', performance: 'emerald', security: 'amber', testing: 'emerald', content: 'cyan', launch: 'indigo', mobile: 'blue', debt: 'slate' }

async function main() {
  console.log('Resetting database…')
  await reset()

  const hash = await bcrypt.hash(PASSWORD, 12)
  const users = {}
  for (const u of USERS) {
    users[u.key] = await prisma.user.create({
      data: {
        name: u.name, email: u.email, passwordHash: hash, title: u.title, bio: u.bio,
        onboardingComplete: true, lastSeenAt: hoursAgo(1),
      },
    })
  }

  // ------------------------------------------------------------ workspaces
  const nexus = await prisma.workspace.create({
    data: { name: 'Nexus Labs', slug: 'nexus-labs', description: 'Core product, design and engineering workspace for the NEXUS platform.', accent: 'indigo', ownerId: users.alex.id },
  })
  const studio = await prisma.workspace.create({
    data: { name: 'Studio North', slug: 'studio-north', description: 'Agency workspace for brand and web client projects.', accent: 'violet', ownerId: users.maya.id },
  })

  const nexusRoles = [['alex', 'OWNER'], ['maya', 'ADMIN'], ['jordan', 'MANAGER'], ['priya', 'MEMBER'], ['sam', 'MEMBER']]
  for (const [key, role] of nexusRoles) {
    await prisma.workspaceMember.create({ data: { workspaceId: nexus.id, userId: users[key].id, role, joinedAt: days(-60) } })
  }
  for (const [key, role] of [['maya', 'OWNER'], ['alex', 'ADMIN'], ['priya', 'MEMBER']]) {
    await prisma.workspaceMember.create({ data: { workspaceId: studio.id, userId: users[key].id, role, joinedAt: days(-20) } })
  }

  // -------------------------------------------------------------- projects
  const P = {}
  async function makeProject(ws, key, data) {
    const project = await prisma.project.create({
      data: {
        workspaceId: ws.id,
        name: data.name,
        description: data.description,
        status: data.status,
        priority: data.priority,
        color: data.color,
        startDate: days(data.start),
        endDate: days(data.end),
        archived: data.archived || false,
        ownerId: users[data.owner].id,
        createdById: users[data.creator || 'alex'].id,
        createdAt: days(data.created || data.start),
      },
    })
    const memberKeys = data.members || ['alex', 'maya', 'jordan', 'priya', 'sam']
    for (const k of memberKeys) {
      await prisma.projectMember.create({ data: { projectId: project.id, userId: users[k].id, role: k === data.owner ? 'LEAD' : 'MEMBER' } })
    }
    P[key] = project
    return project
  }

  await makeProject(nexus, 'web', {
    name: 'NEXUS Web App v2', status: 'ACTIVE', priority: 'HIGH', color: 'indigo', owner: 'alex', start: -45, end: 22, created: -46,
    description: 'Rebuild the core web experience with a new navigation model, faster dashboards and offline-friendly task boards.',
  })
  await makeProject(nexus, 'mobile', {
    name: 'Mobile Companion App', status: 'ACTIVE', priority: 'MEDIUM', color: 'blue', owner: 'jordan', start: -26, end: 44, created: -28,
    description: 'A focused iOS and Android companion app for notifications, quick task capture and messaging on the go.',
  })
  await makeProject(nexus, 'design', {
    name: 'Design System Refresh', status: 'PLANNING', priority: 'MEDIUM', color: 'violet', owner: 'maya', start: 2, end: 52, created: -10,
    description: 'Unify tokens, components and documentation across product surfaces into one accessible design system.',
  })
  await makeProject(nexus, 'billing', {
    name: 'Billing & Subscriptions', status: 'ON_HOLD', priority: 'URGENT', color: 'amber', owner: 'alex', start: -32, end: 8, created: -34,
    description: 'Self-serve plans, usage-based billing and a customer billing portal. Paused pending pricing sign-off.',
  })
  await makeProject(nexus, 'marketing', {
    name: 'Q3 Marketing Website', status: 'COMPLETED', priority: 'MEDIUM', color: 'emerald', owner: 'maya', start: -92, end: -12, created: -94,
    description: 'New marketing site with customer stories, pricing and an interactive product tour.',
  })
  await makeProject(nexus, 'portal', {
    name: 'Customer Portal Migration', status: 'ACTIVE', priority: 'HIGH', color: 'rose', owner: 'jordan', start: -22, end: 30, created: -24,
    description: 'Migrate legacy customer accounts to the new portal with zero downtime and full audit logging.',
  })
  await makeProject(nexus, 'legacy', {
    name: 'Legacy Internal Tools', status: 'COMPLETED', priority: 'LOW', color: 'slate', owner: 'jordan', start: -200, end: -120, created: -200, archived: true, members: ['jordan', 'sam'],
    description: 'Archived tooling kept for reference.',
  })
  await makeProject(studio, 'brand', {
    name: 'Brand Identity Sprint', status: 'ACTIVE', priority: 'HIGH', color: 'violet', owner: 'maya', start: -8, end: 14, created: -9, members: ['maya', 'alex', 'priya'],
    description: 'Identity exploration for a fintech client: logo, typography, colour and motion principles.',
  })
  await makeProject(studio, 'site', {
    name: 'Website Redesign', status: 'PLANNING', priority: 'MEDIUM', color: 'blue', owner: 'maya', start: 6, end: 60, created: -3, members: ['maya', 'priya'],
    description: 'Marketing site redesign for a hospitality client launching next quarter.',
  })

  // ----------------------------------------------------------- task defs
  // [title, status, priority, assignee, dueOffset, estimateMin, labels, extra]
  const TASKS = {
    web: [
      ['Rebuild sidebar navigation with workspace switcher', 'DONE', 'HIGH', 'priya', -26, 300, ['frontend', 'ux'], { done: -28 }],
      ['Design new dashboard information hierarchy', 'DONE', 'HIGH', 'maya', -30, 240, ['design', 'ux'], { done: -31 }],
      ['Implement keyboard command palette', 'DONE', 'MEDIUM', 'priya', -12, 300, ['frontend', 'ux'], { done: -13 }],
      ['Dark theme token audit', 'DONE', 'MEDIUM', 'maya', -18, 180, ['design'], { done: -17 }],
      ['Dashboard stats API with workspace isolation', 'DONE', 'HIGH', 'jordan', -20, 360, ['backend', 'api'], { done: -21 }],
      ['Kanban drag-and-drop with keyboard support', 'IN_PROGRESS', 'HIGH', 'priya', 3, 420, ['frontend', 'ux']],
      ['Global search across projects, tasks and files', 'IN_PROGRESS', 'HIGH', 'jordan', 5, 360, ['backend', 'api']],
      ['Onboarding walkthrough for new workspaces', 'IN_REVIEW', 'MEDIUM', 'maya', 2, 240, ['design', 'ux']],
      ['Task dependencies and recurring tasks UI', 'TODO', 'HIGH', 'priya', 9, 480, ['frontend'], { dependsOn: 5 }],
      ['Realtime notification centre', 'TODO', 'HIGH', 'jordan', 7, 300, ['backend', 'api']],
      ['Loading skeletons for dashboard cards', 'TODO', 'LOW', 'priya', 12, 120, ['frontend'], { dependsOn: 4 }],
      ['Accessibility audit of core flows (WCAG 2.1 AA)', 'TODO', 'HIGH', 'sam', 14, 360, ['ux', 'testing']],
      ['Fix focus trap regression in modal dialogs', 'TODO', 'URGENT', 'priya', -2, 90, ['bug', 'frontend']],
      ['Empty states for projects and files', 'BACKLOG', 'LOW', 'maya', 20, 120, ['design']],
      ['Offline cache for task board data', 'BACKLOG', 'MEDIUM', 'jordan', 26, 480, ['frontend']],
      ['Write v2 release notes', 'BACKLOG', 'LOW', 'alex', 24, 90, ['docs', 'content']],
      ['Migrate legacy widgets to new component library', 'IN_PROGRESS', 'MEDIUM', 'priya', 16, 360, ['frontend', 'debt']],
      ['Profile page with avatar and theme preferences', 'DONE', 'LOW', 'priya', -6, 120, ['frontend'], { done: -5 }],
      ['Fix chart tooltip overflow on small screens', 'TODO', 'MEDIUM', 'priya', -1, 60, ['bug', 'frontend']],
    ],
    mobile: [
      ['Define mobile navigation architecture', 'DONE', 'HIGH', 'jordan', -20, 180, ['mobile', 'ux'], { done: -22 }],
      ['Push notification service (APNs + FCM)', 'DONE', 'HIGH', 'jordan', -10, 480, ['backend', 'mobile'], { done: -9 }],
      ['Quick-capture task sheet design', 'DONE', 'MEDIUM', 'maya', -14, 180, ['design', 'mobile'], { done: -15 }],
      ['Offline-first local task store', 'IN_PROGRESS', 'HIGH', 'jordan', 6, 480, ['mobile']],
      ['Biometric login (Face ID / fingerprint)', 'TODO', 'HIGH', 'jordan', 12, 300, ['mobile', 'security']],
      ['Mobile messaging thread view', 'TODO', 'MEDIUM', 'priya', 15, 360, ['mobile', 'frontend']],
      ['Crash reporting and analytics integration', 'TODO', 'LOW', 'sam', 20, 120, ['mobile']],
      ['App store screenshots and listing copy', 'BACKLOG', 'LOW', 'maya', 30, 120, ['design', 'content']],
      ['Test matrix for iOS 17 and Android 14', 'BACKLOG', 'MEDIUM', 'sam', 28, 240, ['testing']],
      ['Fix cold-start time on older Android devices', 'TODO', 'HIGH', 'jordan', -3, 240, ['bug', 'performance']],
    ],
    design: [
      ['Inventory existing colour and spacing tokens', 'DONE', 'HIGH', 'maya', -5, 240, ['design'], { done: -6 }],
      ['Audit contrast ratios across light and dark themes', 'DONE', 'MEDIUM', 'maya', -2, 180, ['design', 'ux'], { done: -3 }],
      ['Define typography scale and line heights', 'IN_PROGRESS', 'MEDIUM', 'maya', 4, 180, ['design']],
      ['Component API proposal for buttons and inputs', 'TODO', 'HIGH', 'maya', 8, 240, ['design', 'frontend']],
      ['Document motion and transition guidelines', 'TODO', 'MEDIUM', 'maya', 13, 180, ['design', 'docs']],
      ['Icon set consolidation', 'BACKLOG', 'LOW', 'maya', 22, 240, ['design']],
      ['Publish token package to private registry', 'BACKLOG', 'MEDIUM', 'jordan', 30, 180, ['frontend']],
    ],
    billing: [
      ['Evaluate billing providers (Stripe vs Paddle)', 'DONE', 'HIGH', 'alex', -24, 240, ['research'], { done: -23 }],
      ['Draft pricing page copy and plan matrix', 'DONE', 'MEDIUM', 'alex', -16, 180, ['content'], { done: -14 }],
      ['Model usage-based metering events', 'IN_PROGRESS', 'URGENT', 'jordan', -5, 360, ['backend', 'api']],
      ['Customer billing portal mockups', 'TODO', 'HIGH', 'maya', -1, 240, ['design']],
      ['Webhook handling for failed payments', 'TODO', 'URGENT', 'jordan', -4, 300, ['backend', 'api']],
      ['Tax and invoicing requirements review', 'BACKLOG', 'MEDIUM', 'alex', 5, 180, ['research']],
      ['Dunning email sequence copy', 'BACKLOG', 'LOW', 'alex', 10, 90, ['content']],
    ],
    marketing: [
      ['Finalise site information architecture', 'DONE', 'HIGH', 'maya', -70, 180, ['ux'], { done: -72 }],
      ['Design homepage hero and feature sections', 'DONE', 'HIGH', 'maya', -55, 360, ['design'], { done: -57 }],
      ['Write customer story: Northwind Studio', 'DONE', 'MEDIUM', 'alex', -40, 240, ['content'], { done: -42 }],
      ['Build interactive product tour', 'DONE', 'HIGH', 'priya', -30, 480, ['frontend'], { done: -29 }],
      ['Pricing page with plan comparison', 'DONE', 'HIGH', 'priya', -22, 300, ['frontend'], { done: -24 }],
      ['SEO metadata and sitemap', 'DONE', 'MEDIUM', 'jordan', -18, 120, ['frontend'], { done: -18 }],
      ['Cross-browser QA and Lighthouse pass', 'DONE', 'MEDIUM', 'sam', -14, 240, ['testing', 'performance'], { done: -15 }],
      ['Launch day checklist and rollback plan', 'DONE', 'HIGH', 'alex', -12, 120, ['launch', 'docs'], { done: -12 }],
    ],
    portal: [
      ['Map legacy account data model', 'DONE', 'HIGH', 'jordan', -16, 300, ['research', 'backend'], { done: -18 }],
      ['Build ETL pipeline for account import', 'DONE', 'HIGH', 'jordan', -4, 480, ['backend'], { done: -5 }],
      ['Design migration status dashboard', 'DONE', 'MEDIUM', 'maya', -8, 240, ['design'], { done: -8 }],
      ['Audit log for every data change', 'IN_PROGRESS', 'HIGH', 'jordan', 3, 360, ['backend', 'security']],
      ['Dry-run migration on staging copy', 'IN_REVIEW', 'HIGH', 'sam', 1, 240, ['testing']],
      ['Customer communication email templates', 'TODO', 'MEDIUM', 'alex', 6, 120, ['content']],
      ['Rollback plan and runbook', 'TODO', 'HIGH', 'jordan', 9, 180, ['docs']],
      ['Fix duplicate account records in import batch', 'TODO', 'URGENT', 'jordan', -2, 180, ['bug', 'backend']],
      ['Final production cutover rehearsal', 'BACKLOG', 'HIGH', 'sam', 18, 240, ['testing', 'launch']],
      ['Post-migration data integrity checks', 'BACKLOG', 'MEDIUM', 'sam', 24, 180, ['testing']],
    ],
    legacy: [
      ['Archive old reporting service', 'DONE', 'LOW', 'jordan', -125, 120, ['debt'], { done: -126 }],
      ['Remove deprecated admin endpoints', 'DONE', 'LOW', 'jordan', -122, 120, ['debt', 'backend'], { done: -123 }],
    ],
    brand: [
      ['Moodboard and competitive audit', 'DONE', 'HIGH', 'maya', -6, 240, ['design', 'research'], { done: -6 }],
      ['Logo concept exploration (3 directions)', 'IN_PROGRESS', 'HIGH', 'maya', 2, 480, ['design']],
      ['Typography pairing shortlist', 'IN_REVIEW', 'MEDIUM', 'maya', 1, 180, ['design']],
      ['Colour system with accessible palette', 'TODO', 'HIGH', 'maya', 5, 240, ['design', 'ux']],
      ['Motion principles one-pager', 'TODO', 'LOW', 'alex', 9, 120, ['design', 'docs']],
      ['Client presentation deck', 'BACKLOG', 'MEDIUM', 'alex', 12, 180, ['content']],
      ['Export brand assets and usage guide', 'BACKLOG', 'MEDIUM', 'priya', 13, 180, ['docs']],
    ],
    site: [
      ['Content inventory workshop with client', 'TODO', 'HIGH', 'maya', 8, 180, ['research']],
      ['Sitemap and wireframe proposals', 'TODO', 'HIGH', 'maya', 12, 300, ['ux']],
      ['Accessibility requirements checklist', 'BACKLOG', 'MEDIUM', 'priya', 20, 120, ['ux', 'testing']],
      ['Design exploration: three homepage concepts', 'BACKLOG', 'MEDIUM', 'maya', 26, 480, ['design']],
    ],
  }

  const teardown = []
  const taskRefs = {}
  const labelNames = new Set()
  for (const [projectKey, defs] of Object.entries(TASKS)) {
    const project = P[projectKey]
    const ws = project.workspaceId
    const positions = {}
    for (let i = 0; i < defs.length; i++) {
      const [title, status, priority, assignee, dueOffset, estimate, labels, extra = {}] = defs[i]
      const done = status === 'DONE'
      const doneOffset = done ? extra.done ?? dueOffset - 1 : null
      const created = days(done ? Math.min(dueOffset, doneOffset) - 6 : Math.min(-1, dueOffset - 5) - (i % 4), 9, (i * 7) % 60)
      positions[status] = (positions[status] || 0) + 100
      const task = await prisma.task.create({
        data: {
          workspaceId: ws,
          projectId: project.id,
          title,
          description: `${title}. Part of ${project.name}.`,
          status,
          priority,
          assigneeId: users[assignee].id,
          createdById: users[assignee === 'sam' && i % 3 === 0 ? 'jordan' : 'alex'].id,
          dueDate: days(dueOffset, 17, 0),
          startDate: days(done ? doneOffset - 4 : Math.min(dueOffset - 4, -2), 9, 0),
          completedAt: done ? days(doneOffset, 15, 30) : null,
          estimate,
          position: positions[status],
          createdAt: created,
          updatedAt: done ? days(doneOffset, 15, 30) : days(Math.min(0, dueOffset - 1), 12, 0),
          labels: { create: labels.map((l) => { labelNames.add(l); return { workspaceId: ws, name: l, color: LABEL_COLORS[l] || 'indigo' } }) },
          ...(extra.recurrence ? { recurrence: extra.recurrence } : {}),
        },
      })
      taskRefs[`${projectKey}:${i}`] = task
      teardown.push({ task, project, assignee, done })
    }
  }

  // dependencies
  const deps = [
    ['web', 5, 'web', 1], ['web', 8, 'web', 5], ['web', 9, 'web', 4], ['web', 10, 'web', 4], ['web', 6, 'web', 2],
    ['mobile', 4, 'mobile', 0], ['portal', 8, 'portal', 7], ['portal', 9, 'portal', 4], ['billing', 5, 'billing', 1], ['brand', 5, 'brand', 1],
  ]
  for (const [pk, i, dk, di] of deps) {
    const task = taskRefs[`${pk}:${i}`]
    const dep = taskRefs[`${dk}:${di}`]
    if (task && dep) {
      await prisma.taskDependency.create({ data: { taskId: task.id, dependsOnId: dep.id } }).catch(() => {})
    }
  }

  // recurring examples
  await prisma.task.update({ where: { id: taskRefs['web:14'].id }, data: { recurrence: 'WEEKLY', dueDate: days(-4, 17), status: 'DONE', completedAt: days(-4, 16) } })
  await prisma.task.update({ where: { id: taskRefs['mobile:6'].id }, data: { recurrence: 'MONTHLY' } })

  // -------------------------------------------------------------- comments
  const comments = [
    ['web:5', 'jordan', 'Drag interactions feel great on desktop. Please make sure keyboard move works too — arrow keys with a modifier.'],
    ['web:5', 'priya', 'On it. Adding a keyboard sensor and screen-reader announcements for column changes.'],
    ['web:5', 'maya', 'The card elevation on drag is 👌'],
    ['web:6', 'alex', 'Can we include file names in results too? People search for contracts by name.'],
    ['web:12', 'sam', 'Found 4 issues: focus escapes the command palette, two unlabeled icon buttons, and a contrast fail on muted text.'],
    ['web:8', 'maya', 'Copy review done. Shortened steps 3 and 4 so they fit on mobile.'],
    ['web:7', 'jordan', 'API returns grouped counts now. Wiring the frontend next.'],
    ['portal:7', 'jordan', 'Root cause: trailing whitespace in legacy emails. Trimming and de-duplicating by lowercased email.'],
    ['billing:4', 'alex', 'Holding this until pricing sign-off on Friday.'],
    ['mobile:9', 'jordan', 'Profiling shows font loading is the bottleneck on cold start.'],
    ['brand:1', 'maya', 'Direction B is strongest — refining the wordmark spacing now.'],
  ]
  for (const [ref, author, body] of comments) {
    const task = taskRefs[ref]
    if (!task) continue
    await prisma.taskComment.create({
      data: { taskId: task.id, authorId: users[author].id, body, createdAt: days(task.status === 'DONE' ? -2 : -1, 11 + (comments.indexOf(comments.find((c) => c[0] === ref && c[2] === body))) % 6) },
    })
  }

  // --------------------------------------------------------------- activity
  const activitySeed = []
  for (const { task, project, assignee, done } of teardown) {
    activitySeed.push({
      ws: project.workspaceId,
      actorId: task.createdById,
      action: 'task.created',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, project: project.name },
      createdAt: task.createdAt,
    })
    if (done) {
      activitySeed.push({ ws: project.workspaceId, actorId: users[assignee].id, action: 'task.status_changed', entityType: 'task', entityId: task.id, metadata: { title: task.title, status: 'DONE' }, createdAt: task.completedAt })
    } else if (task.status !== 'BACKLOG') {
      activitySeed.push({ ws: project.workspaceId, actorId: users[assignee].id, action: 'task.status_changed', entityType: 'task', entityId: task.id, metadata: { title: task.title, status: task.status }, createdAt: days(-Math.max(1, Math.min(4, Math.abs(Math.ceil((task.dueDate - now) / DAY)))), 14) })
    }
  }
  for (const project of Object.values(P)) {
    activitySeed.push({ ws: project.workspaceId, actorId: project.createdById, action: 'project.created', entityType: 'project', entityId: project.id, metadata: { name: project.name }, createdAt: project.createdAt })
  }
  activitySeed.push({ ws: nexus.id, actorId: users.alex.id, action: 'workspace.created', entityType: 'workspace', entityId: nexus.id, metadata: { name: nexus.name }, createdAt: days(-60) })
  activitySeed.push({ ws: studio.id, actorId: users.maya.id, action: 'workspace.created', entityType: 'workspace', entityId: studio.id, metadata: { name: studio.name }, createdAt: days(-20) })
  activitySeed.push({ ws: nexus.id, actorId: users.maya.id, action: 'member.invited', entityType: 'member', entityId: users.sam.id, metadata: { name: 'Sam Okafor', role: 'MEMBER' }, createdAt: days(-55) })
  activitySeed.push({ ws: nexus.id, actorId: users.alex.id, action: 'member.role_changed', entityType: 'member', entityId: users.maya.id, metadata: { name: 'Maya Chen', role: 'ADMIN' }, createdAt: days(-48) })
  activitySeed.push({ ws: nexus.id, actorId: users.alex.id, action: 'project.updated', entityType: 'project', entityId: P.billing.id, metadata: { name: P.billing.name, status: 'ON_HOLD' }, createdAt: days(-3, 16) })
  activitySeed.push({ ws: nexus.id, actorId: users.maya.id, action: 'comment.created', entityType: 'task', entityId: taskRefs['web:5'].id, metadata: { title: taskRefs['web:5'].title }, createdAt: hoursAgo(5) })
  activitySeed.push({ ws: nexus.id, actorId: users.jordan.id, action: 'task.updated', entityType: 'task', entityId: taskRefs['web:6'].id, metadata: { title: taskRefs['web:6'].title }, createdAt: hoursAgo(3) })
  activitySeed.push({ ws: studio.id, actorId: users.maya.id, action: 'project.created', entityType: 'project', entityId: P.site.id, metadata: { name: P.site.name }, createdAt: days(-3) })
  await prisma.activityLog.createMany({
    data: activitySeed.map(({ ws, metadata, ...rest }) => ({
      ...rest,
      workspaceId: ws,
      metadata: metadata ? JSON.stringify(metadata) : null,
    })),
  })

  // ---------------------------------------------------------- conversations
  async function makeConversation(wsId, { name, isGroup, memberKeys, creator, messages, readHoursAgo = {} }) {
    const conv = await prisma.conversation.create({
      data: {
        workspaceId: wsId,
        name: name || null,
        isGroup: !!isGroup,
        createdById: users[creator].id,
        createdAt: hoursAgo(72),
        updatedAt: messages[messages.length - 1].at,
        members: { create: memberKeys.map((k) => ({ userId: users[k].id, lastReadAt: hoursAgo(readHoursAgo[k] ?? 72), joinedAt: hoursAgo(72) })) },
      },
    })
    for (const m of messages) {
      await prisma.message.create({ data: { conversationId: conv.id, senderId: users[m.from].id, body: m.body, createdAt: m.at } })
    }
    return conv
  }

  await makeConversation(nexus.id, {
    memberKeys: ['alex', 'maya'], creator: 'alex',
    readHoursAgo: { alex: 3, maya: 0.2 },
    messages: [
      { from: 'alex', body: 'Hey Maya — how is the onboarding walkthrough looking?', at: hoursAgo(26) },
      { from: 'maya', body: 'Really close. Three steps, each under 20 words. Want to see the flow before I mark it in review?', at: hoursAgo(25) },
      { from: 'alex', body: 'Yes please. Also can we highlight the command palette in step 2?', at: hoursAgo(24.5) },
      { from: 'maya', body: 'Good call. I added a callout with the ⌘K shortcut. Pushed new frames to the project files.', at: hoursAgo(2) },
      { from: 'maya', body: 'Let me know if the tone feels right — trying to keep it calm and direct.', at: hoursAgo(1.2) },
    ],
  })
  await makeConversation(nexus.id, {
    memberKeys: ['alex', 'jordan'], creator: 'jordan',
    readHoursAgo: { alex: 0.5, jordan: 0.4 },
    messages: [
      { from: 'jordan', body: 'Search API is merged. Supports projects, tasks, files, members and events.', at: hoursAgo(20) },
      { from: 'alex', body: 'Nice. Response time?', at: hoursAgo(19.5) },
      { from: 'jordan', body: 'Under 40ms for 10k tasks locally. Indexes on workspaceId and title.', at: hoursAgo(19.2) },
      { from: 'alex', body: 'Great — let’s demo it at standup tomorrow.', at: hoursAgo(8) },
      { from: 'jordan', body: 'Deal. I’ll also bring the billing metering spike.', at: hoursAgo(7.5) },
    ],
  })
  await makeConversation(nexus.id, {
    name: 'Product Squad', isGroup: true, memberKeys: ['alex', 'maya', 'jordan', 'priya', 'sam'], creator: 'alex',
    readHoursAgo: { alex: 30, maya: 1, jordan: 1, priya: 1, sam: 1 },
    messages: [
      { from: 'alex', body: 'Morning all — sprint goal this week: ship the task views and get search into review.', at: hoursAgo(30) },
      { from: 'priya', body: 'Kanban DnD is working with mouse and keyboard. Calendar view next.', at: hoursAgo(28) },
      { from: 'sam', body: 'I’ll start the accessibility pass on the board today. Any known gaps?', at: hoursAgo(27.5) },
      { from: 'maya', body: 'Focus rings on cards are in the polish list, everything else should be ready.', at: hoursAgo(27) },
      { from: 'jordan', body: 'Realtime notifications are wired to the socket server — give them a try.', at: hoursAgo(5) },
      { from: 'priya', body: 'Just tried it, notifications pop in instantly. 🎉', at: hoursAgo(4.5) },
    ],
  })
  await makeConversation(nexus.id, {
    name: 'Design Critique', isGroup: true, memberKeys: ['maya', 'priya', 'alex', 'sam'], creator: 'maya',
    readHoursAgo: { maya: 2, priya: 2, alex: 0.1, sam: 2 },
    messages: [
      { from: 'maya', body: 'Dropping the new dashboard frames in Files — feedback by Thursday please.', at: hoursAgo(9) },
      { from: 'sarah', body: '', at: hoursAgo(8) },
      { from: 'sam', body: 'The overdue card is much clearer now. Minor nit: the sparkline needs an aria label.', at: hoursAgo(6) },
      { from: 'priya', body: 'Agree. I can pick up the sparkline accessibility fix after DnD.', at: hoursAgo(5.5) },
    ].filter((m) => m.from !== 'sarah'),
  })
  await makeConversation(studio.id, {
    name: 'Brand Sprint', isGroup: true, memberKeys: ['maya', 'alex', 'priya'], creator: 'maya',
    readHoursAgo: { maya: 1, alex: 40, priya: 1 },
    messages: [
      { from: 'maya', body: 'Client loved direction B. Refining the wordmark now.', at: hoursAgo(40) },
      { from: 'alex', body: 'Brilliant. Can we present the colour system alongside it?', at: hoursAgo(38) },
      { from: 'maya', body: 'Yes — added accessible palette variants to the board.', at: hoursAgo(20) },
    ],
  })

  // --------------------------------------------------------- calendar events
  const events = [
    [nexus.id, 'Daily standup', 'MEETING', 'blue', 0, 9, 0, 0, 9, 15, 'alex'],
    [nexus.id, 'Sprint planning', 'MEETING', 'indigo', 1, 10, 0, 1, 11, 0, 'alex'],
    [nexus.id, 'Design review — onboarding', 'MEETING', 'violet', 2, 14, 0, 2, 15, 0, 'maya'],
    [nexus.id, 'Accessibility audit checkpoint', 'MEETING', 'amber', 4, 11, 0, 4, 11, 45, 'sam'],
    [nexus.id, 'v2 launch readiness', 'EVENT', 'emerald', 9, 15, 0, 9, 16, 0, 'alex'],
    [nexus.id, 'Billing pricing sign-off', 'EVENT', 'rose', 3, 13, 0, 3, 14, 0, 'alex'],
    [nexus.id, 'Customer portal cutover', 'EVENT', 'rose', 12, 9, 0, 12, 12, 0, 'jordan'],
    [nexus.id, 'Retrospective', 'MEETING', 'indigo', -3, 16, 0, -3, 17, 0, 'jordan'],
    [studio.id, 'Client presentation — logo directions', 'MEETING', 'violet', 5, 11, 0, 5, 12, 0, 'maya'],
    [studio.id, 'Website kickoff workshop', 'MEETING', 'blue', 8, 10, 0, 8, 12, 0, 'maya'],
  ]
  for (const [wsId, title, type, color, dayOffset, sh, sm, eDay, eh, em, creator] of events) {
    const start = days(dayOffset, sh, sm)
    const end = days(eDay, eh, em)
    const past = dayOffset < 0
    await prisma.calendarEvent.create({
      data: {
        workspaceId: wsId, title, type, color, start, end, allDay: false,
        description: type === 'MEETING' ? 'Recurring team sync.' : 'Milestone on the workspace calendar.',
        createdById: users[creator].id,
        createdAt: days(past ? -6 : -2),
        ...(title.startsWith('Daily standup') ? {} : {}),
      },
    })
  }

  // ------------------------------------------------------------------ files
  const uploadRoot = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads')
  async function seedFile(wsId, project, uploader, name, mime, content) {
    const dir = path.join(uploadRoot, wsId)
    fs.mkdirSync(dir, { recursive: true })
    const storedName = `${crypto.randomUUID()}${path.extname(name)}`
    const buf = Buffer.from(content, 'utf8')
    fs.writeFileSync(path.join(dir, storedName), buf)
    await prisma.uploadedFile.create({
      data: { workspaceId: wsId, projectId: project?.id || null, uploadedById: users[uploader].id, name, storedName, mimeType: mime, size: buf.length, createdAt: days(-Math.floor(rand() * 12) - 1, 12) },
    })
  }
  await seedFile(nexus.id, P.web, 'alex', 'v2-release-checklist.md', 'text/markdown', '# NEXUS v2 Release Checklist\n\n- [x] Auth and onboarding\n- [x] Dashboard analytics\n- [ ] Task calendar view\n- [ ] Accessibility audit\n- [ ] Release notes\n')
  await seedFile(nexus.id, P.web, 'priya', 'task-board-spec.txt', 'text/plain', 'Task board behaviour\n\n- Five status columns\n- Drag and drop with keyboard support\n- Position persisted per column\n- Changes are reflected in table and calendar views\n')
  await seedFile(nexus.id, P.billing, 'alex', 'pricing-experiments.csv', 'text/csv', 'plan,monthly_price,annual_price,seats_included\nStarter,0,0,3\nTeam,12,120,10\nBusiness,29,290,25\nEnterprise,Custom,Custom,Unlimited\n')
  await seedFile(nexus.id, P.design, 'maya', 'design-tokens-audit.json', 'application/json', JSON.stringify({ colors: 46, duplicates: 11, spacingSteps: [4, 8, 12, 16, 24, 32, 48], contrastFails: 3 }, null, 2))
  await seedFile(nexus.id, P.portal, 'jordan', 'migration-runbook.txt', 'text/plain', 'Customer Portal Migration Runbook\n\n1. Freeze legacy writes\n2. Run ETL import (dry run first)\n3. Verify record counts and checksums\n4. Enable portal writes\n5. Monitor error rates for 24h\n')
  await seedFile(nexus.id, null, 'maya', 'brand-notes.txt', 'text/plain', 'Brand exploration notes — voice: calm, confident, precise. Avoid hype.\n')
  await seedFile(studio.id, P.brand, 'maya', 'brand-direction-b.txt', 'text/plain', 'Direction B — geometric wordmark, warm neutral palette, generous spacing.\n')

  // ---------------------------------------------------------- notifications
  const notifs = [
    ['alex', nexus.id, 'TASK_COMPLETED', 'Task completed', 'Jordan completed "Build ETL pipeline for account import"', '/tasks', true, days(-5, 16)],
    ['alex', nexus.id, 'PROJECT_UPDATED', 'Project updated', 'Maya updated "Design System Refresh"', '/projects', true, days(-3, 12)],
    ['alex', nexus.id, 'TASK_COMPLETED', 'Task completed', 'Priya completed "Profile page with avatar and theme preferences"', '/tasks', true, days(-5, 17)],
    ['alex', nexus.id, 'DEADLINE', 'Deadline approaching', '"Webhook handling for failed payments" is overdue', '/tasks', true, days(-1, 9)],
    ['alex', nexus.id, 'MESSAGE', 'Maya Chen sent you a message', 'Let me know if the tone feels right — trying to keep it calm and direct.', '/messages', false, hoursAgo(1.2)],
    ['alex', nexus.id, 'INVITATION', 'You were added to Studio North', 'Maya Chen invited you as admin.', '/dashboard', true, days(-20)],
    ['maya', nexus.id, 'TASK_ASSIGNED', 'New task assigned to you', 'Alex assigned you "Onboarding walkthrough for new workspaces"', '/tasks', false, days(-2, 10)],
    ['priya', nexus.id, 'TASK_ASSIGNED', 'New task assigned to you', 'Jordan assigned you "Task dependencies and recurring tasks UI"', '/tasks', false, days(-1, 9)],
    ['jordan', nexus.id, 'TASK_COMPLETED', 'Task completed', 'Priya completed "Implement keyboard command palette"', '/tasks', true, days(-13, 15)],
    ['sam', nexus.id, 'TASK_ASSIGNED', 'New task assigned to you', 'Alex assigned you "Accessibility audit of core flows (WCAG 2.1 AA)"', '/tasks', false, days(-2, 11)],
  ]
  for (const [user, wsId, type, title, body, link, read, createdAt] of notifs) {
    await prisma.notification.create({ data: { userId: users[user].id, workspaceId: wsId, type, title, body, link, read, createdAt } })
  }
  // A few unread notifications for the demo account
  for (const [type, title, body, link, createdAt] of [
    ['TASK_ASSIGNED', 'New task assigned to you', 'Jordan assigned you "Kanban drag-and-drop with keyboard support"', '/tasks', hoursAgo(3)],
    ['TASK_COMPLETED', 'Task completed', 'Priya completed "Implement keyboard command palette"', '/tasks', hoursAgo(6)],
    ['DEADLINE', 'Deadline approaching', '"Fix chart tooltip overflow on small screens" is due today.', '/tasks', hoursAgo(2)],
  ]) {
    await prisma.notification.create({ data: { userId: users.alex.id, workspaceId: nexus.id, type, title, body, link, read: false, createdAt } })
  }

  const counts = {
    users: await prisma.user.count(),
    workspaces: await prisma.workspace.count(),
    projects: await prisma.project.count(),
    tasks: await prisma.task.count(),
    messages: await prisma.message.count(),
    events: await prisma.calendarEvent.count(),
    files: await prisma.uploadedFile.count(),
    notifications: await prisma.notification.count(),
  }
  console.log('Seed complete:', counts)
  console.log(`\nDemo accounts (password: ${PASSWORD})`)
  for (const u of USERS) console.log(`  ${u.role || ''}${u.email.padEnd(18)} ${u.name} — ${u.title}`)
}

main()
  .catch((e) => {
    console.error('Seed failed:', e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
