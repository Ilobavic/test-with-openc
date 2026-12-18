/** @vitest-environment node */
import { describe, expect, it } from 'vitest'
import request from 'supertest'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-1234567890'

// The Vercel function entry must be a usable Express handler on its own.
const { default: app } = await import('../../api/index.js')

describe('Vercel entry point', () => {
  it('serves the health endpoint', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
  })

  it('returns a JSON 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist')
    expect(res.status).toBe(404)
    expect(res.body.error).toBeTruthy()
  })
})
