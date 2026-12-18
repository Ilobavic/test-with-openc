import { test, expect } from '@playwright/test'

test('login and load dashboard', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@nexus.app')
  await page.getByLabel('Password').fill('Demo1234!')
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByRole('heading', { name: /good|dashboard/i }).first()).toBeVisible()
})
