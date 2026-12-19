import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

async function launch(env: Record<string, string> = {}): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, VESPER_USER_DATA: mkdtempSync(join(tmpdir(), 'vesper-ud-')), ...env } as Record<string, string>
  })
}

test('diagnostics run real environment checks', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await expect(page).toHaveTitle('Vesper')
  await page.getByRole('button', { name: 'Диагностика' }).click()
  await expect(page.getByRole('heading', { name: 'Диагностика окружения' })).toBeVisible()
  for (const id of ['node', 'git', 'claude', 'apikey']) await expect(page.getByTestId(`check-${id}`)).toBeVisible()
  await expect(page.getByTestId('check-git')).toHaveClass(/check-ok/)
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')
  await app.close()
})

test('an opened project shows its chat and real (empty) session list', async () => {
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-item').first().click()
  await expect(page.getByText('В этом проекте ещё нет сессий Claude Code.')).toBeVisible()
  await expect(page.getByTestId('composer')).toBeVisible()
  await expect(page.getByTestId('send')).toBeDisabled()
  await app.close()
})

// Talks to the real Claude Code agent: opt-in, because it uses the account's quota.
test('real agent round trip (VESPER_E2E_AGENT=1)', async () => {
  test.skip(!process.env.VESPER_E2E_AGENT, 'set VESPER_E2E_AGENT=1 to run against the real agent')
  const project = mkdtempSync(join(tmpdir(), 'vesper-agent-'))
  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('composer').fill('Reply with exactly the word: pong. Do not use any tools.')
  await page.getByTestId('send').click()
  // Either a finished turn or a surfaced error (for example, not logged in). Never silence.
  await expect(page.locator('[data-testid="result"], .error-banner').first()).toBeVisible({ timeout: 90_000 })
  console.log('timeline:', await page.getByTestId('timeline').innerText())
  await app.close()
})
