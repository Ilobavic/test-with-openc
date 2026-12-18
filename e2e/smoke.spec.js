import { test, expect } from '@playwright/test'

test('login and load dashboard', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('demo@nexus.app')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening), Alex/ })).toBeVisible()
  await expect(page.getByText(/what's happening across Nexus Labs/)).toBeVisible()
})
