import { test, expect } from '@playwright/test'

const ROUTES = [
  ['/projects', /Projects/],
  ['/tasks', /Tasks/],
  ['/team', /Team/],
  ['/messages', /Messages/],
  ['/calendar', /Calendar/],
  ['/files', /Files/],
  ['/analytics', /Analytics/],
  ['/notifications', /Notifications/],
  ['/settings', /Settings/],
]

test('authenticated navigation renders every main page', async ({ page }) => {
  const pageErrors = []
  page.on('pageerror', (err) => pageErrors.push(err.message))

  await page.goto('/login')
  await page.getByLabel('Email address').fill('demo@nexus.app')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard/)

  for (const [path, heading] of ROUTES) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading }).first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/couldn.?t load/i)).toHaveCount(0)
  }

  expect(pageErrors).toEqual([])
})
