# Vesper — правила для агента

Vesper — личная desktop-среда разработки с ИИ (Electron + React + TypeScript). Главный документ с целями: `docs/PROJECT_BRIEF.md` (проект в брифе назван NOVACODE, новое имя — Vesper). Сверяйся с ним перед каждой существенной задачей.

## Жёсткие правила
- Никаких заглушек, выдаваемых за работающие функции. Если возможности нет в интеграции, кнопки в интерфейсе тоже нет.
- Не заявлять, что тесты прошли, если они не запускались.
- Никогда не читать, не копировать и не хранить токены входа claude.ai. Вход только через сам Claude Code (`/login`) или API-ключ пользователя, сохранённый через Electron `safeStorage`.
- Не использовать «Claude Code» и логотипы Anthropic в названии и логотипе продукта.
- Renderer изолирован: `contextIsolation: true`, `sandbox: true`, без `nodeIntegration`. Диск, процессы и ключи только в main-процессе, доступ из окна через узкий мост `window.vesper` в `src/preload`.

## Структура
- `src/main` — главный процесс (окно, IPC, диагностика; дальше agent-runtime, providers, workspace, terminal, voice, security, storage).
- `src/preload` — мост `window.vesper`.
- `src/renderer` — React-интерфейс.
- `src/shared` — типы и zod-схемы, общие для всех процессов.
- `tests/unit` (Vitest), `tests/e2e` (Playwright + Electron).

## Команды
- `npm run dev` — запуск с HMR.
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`.
- `npm run dist` — установщик Windows в `release/`.
