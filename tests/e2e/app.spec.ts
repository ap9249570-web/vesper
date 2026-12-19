import { _electron as electron, expect, test } from '@playwright/test'

test('window opens and runs real environment diagnostics', async () => {
  const app = await electron.launch({ args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] })
  const page = await app.firstWindow()

  await expect(page).toHaveTitle('Vesper')
  await expect(page.getByRole('heading', { name: 'Диагностика окружения' })).toBeVisible()

  // Each check must finish with a real status, never stay blank.
  for (const id of ['node', 'git', 'claude', 'apikey']) {
    await expect(page.getByTestId(`check-${id}`)).toBeVisible()
  }
  // The test machine always has git (CI checks it out), so this one must be found.
  await expect(page.getByTestId('check-git')).toHaveClass(/check-ok/)

  // Renderer must not have Node access.
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')

  await app.close()
})
