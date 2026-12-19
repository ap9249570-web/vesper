# Vesper

Личная desktop-среда разработки с ИИ. Основной агент — Claude Code, подключённый через официальный Claude Agent SDK.

Статус: **этап 0 — каркас.** Сейчас приложение открывает окно и проверяет окружение (Node.js, Git, Claude Code CLI, наличие `ANTHROPIC_API_KEY`). Чат с агентом появится на этапе 1–2. План: `docs/PROJECT_BRIEF.md` и документ плана в проекте.

## Требования
- Windows 10/11 x64
- Node.js 22 LTS или новее, Git
- Claude Code с выполненным входом (`claude`, затем `/login`) или собственный API-ключ из Claude Console

## Запуск
```bash
npm install
npm run dev
```

## Проверки
```bash
npm run typecheck
npm run lint
npm test          # unit-тесты (Vitest)
npm run test:e2e  # сборка + запуск окна через Playwright
npm run dist      # установщик в release/
```

Vesper работает на Claude Code, но не связан с Anthropic и не одобрен ею.
