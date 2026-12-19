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
  await page.getByTestId('nav-diagnostics').click()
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
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await expect(page.getByText('В этом проекте ещё нет чатов.')).toBeVisible()
  // History can be folded away and opened again.
  await page.getByTestId('history-toggle').click()
  await expect(page.getByText('В этом проекте ещё нет чатов.')).toBeHidden()
  await page.getByTestId('history-toggle').click()
  await expect(page.getByText('В этом проекте ещё нет чатов.')).toBeVisible()
  await expect(page.getByTestId('composer')).toBeVisible()
  await expect(page.getByTestId('send')).toBeDisabled()
  await app.close()
})

test('Ctrl+K palette jumps to a section', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await expect(page.getByTestId('sidebar')).toBeVisible()
  await page.keyboard.press('Control+k')
  await expect(page.getByTestId('palette')).toBeVisible()
  await page.getByTestId('palette-input').fill('диагн')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('palette')).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Диагностика окружения' })).toBeVisible()
  await app.close()
})

test('plugins page reads the real plugin state from Claude Code', async () => {
  test.setTimeout(150_000)
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-plugins').click()
  // Either the list of installed plugins or the empty hint, from the real CLI. Never an error.
  await expect(page.getByTestId('installed-plugin').or(page.getByText('Плагинов пока нет')).first()).toBeVisible({ timeout: 120_000 })
  await expect(page.locator('.error-banner')).toHaveCount(0)
  await page.getByTestId('plugins-tab-catalog').click()
  await expect(page.getByTestId('catalog-search')).toBeVisible()
  await app.close()
})

test('MCP: connect the browser preset and see it running in the real agent', async () => {
  test.setTimeout(240_000)
  // A throwaway home, so the test never touches the real Claude Code config.
  const home = mkdtempSync(join(tmpdir(), 'vesper-home-'))
  const app = await launch({ HOME: home, USERPROFILE: home })
  // Answer the main-process confirmation dialog with its first button ("Подключить").
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as typeof dialog.showMessageBox
  })
  const page = await app.firstWindow()
  await page.getByTestId('nav-mcp').click()
  await expect(page.getByText('Пока ни одного.')).toBeVisible({ timeout: 90_000 })
  const preset = page.getByTestId('mcp-preset').filter({ hasText: 'Playwright' })
  await preset.getByRole('button', { name: 'Подключить' }).click()
  const server = page.getByTestId('mcp-server').filter({ hasText: 'playwright' })
  await expect(server).toBeVisible({ timeout: 150_000 })
  console.log('mcp server:', await server.innerText())
  await expect(server).toContainText('работает')
  await app.close()
})

test('model picker lists Claude and Codex models from the agents themselves', async () => {
  test.setTimeout(120_000)
  const home = mkdtempSync(join(tmpdir(), 'vesper-home-'))
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  const { mkdirSync } = await import('node:fs')
  mkdirSync(join(home, '.codex'))
  const app = await launch({ VESPER_E2E_PROJECT: project, CODEX_HOME: join(home, '.codex') })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('model-picker').click()
  await expect(page.getByTestId('model-item').filter({ hasText: 'Opus' }).first()).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('model-item').filter({ hasText: 'Haiku' }).first()).toBeVisible()
  // Codex answers model/list without sign-in; with a fresh CODEX_HOME it reports no account.
  await page.getByTestId('provider-tab-codex').click()
  await expect(page.getByTestId('model-item').filter({ hasText: 'GPT' }).first()).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('codex-login')).toBeVisible()
  await expect(page.getByTestId('effort-chip')).toBeVisible()
  await expect(page.getByTestId('voice-btn')).toBeVisible()
  await app.close()
})

test('Gemini tab asks for its own sign-in when the CLI has none', async () => {
  test.setTimeout(150_000)
  const home = mkdtempSync(join(tmpdir(), 'vesper-home-'))
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  const app = await launch({
    VESPER_E2E_PROJECT: project,
    HOME: home,
    USERPROFILE: home,
    GEMINI_API_KEY: '',
    GOOGLE_API_KEY: '',
    GOOGLE_GENAI_USE_VERTEXAI: ''
  })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('model-picker').click()
  await page.getByTestId('provider-tab-gemini').click()
  await expect(page.getByTestId('gemini-login')).toBeVisible({ timeout: 90_000 })
  await app.close()
})

test('effort slider heats up with each level and emits particles', async () => {
  test.setTimeout(120_000)
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('effort-chip').click({ timeout: 60_000 })
  const slider = page.getByTestId('effort-slider')
  await expect(slider).toBeVisible()
  await slider.focus()
  await page.keyboard.press('Home')
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveAttribute('data-heat', '0')
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveAttribute('data-heat', '4')
  await expect(page.locator('.effort-fx .fx').first()).toBeAttached({ timeout: 5_000 })
  await expect(page.locator('.effort-ultra')).toBeVisible()
  // Esc closes the big panel; the chip keeps the chosen level.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('effort-pop')).toBeHidden()
  await app.close()
})

test('settings survive a restart: project, model, panels', async () => {
  test.setTimeout(150_000)
  const userData = mkdtempSync(join(tmpdir(), 'vesper-ud-'))
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  let app = await launch({ VESPER_E2E_PROJECT: project, VESPER_USER_DATA: userData })
  let page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('model-picker').click()
  await page.getByTestId('model-item').filter({ hasText: 'Sonnet' }).first().click({ timeout: 60_000 })
  await page.getByTestId('toggle-tree').click()
  await expect(page.getByTestId('file-tree')).toBeVisible()
  await app.close()

  app = await launch({ VESPER_E2E_PROJECT: project, VESPER_USER_DATA: userData })
  page = await app.firstWindow()
  // No clicks: the last project, model and open panels come back on their own.
  await expect(page.getByTestId('file-tree')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('model-picker')).toContainText('Sonnet', { timeout: 60_000 })
  await app.close()
})

test('local models tab reports Ollama honestly when it is not running', async () => {
  test.setTimeout(120_000)
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  // A port where nothing listens, so the test does not depend on a local Ollama.
  const app = await launch({ VESPER_E2E_PROJECT: project, OLLAMA_HOST: '127.0.0.1:9' })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('model-picker').click({ timeout: 60_000 })
  await page.getByTestId('provider-tab-ollama').click()
  await expect(page.getByText('Ollama не запущена или не установлена.')).toBeVisible({ timeout: 15_000 })
  await app.close()
})

test('workspace: file tree, editor, live changes, git diff and terminal', async () => {
  const { execFileSync } = await import('node:child_process')
  const { writeFileSync } = await import('node:fs')
  const project = mkdtempSync(join(tmpdir(), 'vesper-ws-'))
  const g = (...args: string[]): void => {
    execFileSync('git', args, { cwd: project })
  }
  writeFileSync(join(project, 'hello.ts'), 'export const a = 1\n')
  g('init', '-q')
  g('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '.')
  g('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init')

  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()

  await page.getByTestId('toggle-tree').click()
  // Tree lists the real file; opening it shows Monaco with its content.
  await page.getByTestId('tree-row').filter({ hasText: 'hello.ts' }).click()
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('export const a = 1')

  // A change made on disk (as the agent would) shows up live in the changes tab.
  writeFileSync(join(project, 'hello.ts'), 'export const a = 2\n')
  writeFileSync(join(project, 'new.txt'), 'x\n')
  await expect(page.getByTestId('tab-changes')).toContainText('2', { timeout: 10_000 })
  await expect(page.locator('.monaco-editor .view-lines').first()).toContainText('export const a = 2')
  await page.getByTestId('tab-changes').click()
  await expect(page.getByTestId('changes')).toContainText('new.txt')
  await expect(page.locator('.monaco-diff-editor')).toBeVisible()

  // The terminal runs a real shell in the project folder.
  await page.getByTestId('toggle-terminal').click()
  await expect(page.getByTestId('terminal')).toBeVisible()
  await page.locator('.xterm-helper-textarea').focus()
  // The expected text appears only in the output, never in the typed command, so this proves output is visible.
  await page.keyboard.type(process.platform === 'win32' ? 'echo ("vesper-"+(6*7))\r' : 'echo vesper-$((6*7))\r')
  await expect(page.locator('.xterm-rows')).toContainText('vesper-42', { timeout: 15_000 })
  await app.close()
})

// Talks to the real Claude Code agent: opt-in, because it uses the account's quota.
test('real agent round trip (VESPER_E2E_AGENT=1)', async () => {
  test.skip(!process.env.VESPER_E2E_AGENT, 'set VESPER_E2E_AGENT=1 to run against the real agent')
  const project = mkdtempSync(join(tmpdir(), 'vesper-agent-'))
  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('composer').fill('Reply with exactly the word: pong. Do not use any tools.')
  await page.getByTestId('send').click()
  // Either a finished turn or a surfaced error (for example, not logged in). Never silence.
  await expect(page.locator('[data-testid="result"], .error-banner').first()).toBeVisible({ timeout: 90_000 })
  console.log('timeline:', await page.getByTestId('timeline').innerText())
  await app.close()
})

// Real agent edits files through the permission flow: opt-in, uses quota.
test('real agent writes files after the user allows it (VESPER_E2E_AGENT=1)', async () => {
  test.skip(!process.env.VESPER_E2E_AGENT, 'set VESPER_E2E_AGENT=1 to run against the real agent')
  test.setTimeout(240_000)
  const { existsSync, readFileSync } = await import('node:fs')
  const project = mkdtempSync(join(tmpdir(), 'vesper-agent-'))
  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page
    .getByTestId('composer')
    .fill('Create two files in the current directory: a.txt containing exactly "alpha" and b.txt containing exactly "beta". Use the Write tool. Then stop.')
  await page.getByTestId('send').click()

  // Approve every permission request the agent makes until the turn finishes.
  const deadline = Date.now() + 200_000
  while (Date.now() < deadline) {
    if (await page.getByTestId('result').count()) break
    const allow = page.locator('[data-testid="permission"] button', { hasText: /^Разрешить$/ }).first()
    if (await allow.isVisible().catch(() => false)) await allow.click()
    await page.waitForTimeout(500)
  }
  console.log('timeline:', await page.getByTestId('timeline').innerText())
  await expect(page.getByTestId('result')).toBeVisible()
  expect(existsSync(join(project, 'a.txt')) && readFileSync(join(project, 'a.txt'), 'utf8').trim()).toBe('alpha')
  expect(existsSync(join(project, 'b.txt')) && readFileSync(join(project, 'b.txt'), 'utf8').trim()).toBe('beta')
  await app.close()
})

// Real Codex (ChatGPT) turn: opt-in, needs `codex login` and uses the ChatGPT plan's limits.
test('real Codex round trip (VESPER_E2E_CODEX=1)', async () => {
  test.skip(!process.env.VESPER_E2E_CODEX, 'set VESPER_E2E_CODEX=1 to run against the real Codex agent')
  test.setTimeout(180_000)
  const project = mkdtempSync(join(tmpdir(), 'vesper-codex-'))
  const app = await launch({ VESPER_E2E_PROJECT: project })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('model-picker').click()
  await page.getByTestId('provider-tab-codex').click()
  await page.getByTestId('model-item').filter({ hasText: 'GPT' }).first().click({ timeout: 60_000 })
  await page.getByTestId('composer').fill('Reply with exactly the word: pong. Do not run any commands.')
  await page.getByTestId('send').click()
  await expect(page.locator('[data-testid="result"], .error-banner').first()).toBeVisible({ timeout: 150_000 })
  console.log('timeline:', await page.getByTestId('timeline').innerText())
  await expect(page.getByTestId('result')).toBeVisible()
  await app.close()
})

// Real voice input: Chromium plays a WAV file as the microphone and Whisper (downloaded on first use,
// about 250 MB) turns it into text in the input box. Opt-in: VESPER_E2E_VOICE=<path to a speech .wav>.
test('voice input puts recognised speech into the input box', async () => {
  const wav = process.env.VESPER_E2E_VOICE
  test.skip(!wav, 'set VESPER_E2E_VOICE to a speech .wav file')
  test.setTimeout(900_000)
  const project = mkdtempSync(join(tmpdir(), 'vesper-proj-'))
  const app = await launch({ VESPER_E2E_PROJECT: project, VESPER_E2E_FAKE_MIC: wav! })
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as typeof dialog.showMessageBox
  })
  const page = await app.firstWindow()
  await page.getByTestId('project-switcher').click()
  await page.getByTestId('project-item').first().click()
  await page.getByTestId('voice-btn').click()
  await page.waitForTimeout(Number(process.env.VESPER_E2E_VOICE_SECONDS ?? 5) * 1000)
  await page.getByTestId('voice-btn').click()
  await expect(page.getByTestId('composer')).not.toHaveValue('', { timeout: 840_000 })
  console.log('recognised:', await page.getByTestId('composer').inputValue())
  await app.close()
})
