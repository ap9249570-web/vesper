import { useCallback, useEffect, useState } from 'react'
import type { CheckResult, DiagnosticsReport } from '@shared/diagnostics'

const STATUS_TEXT: Record<CheckResult['status'], string> = {
  ok: 'Найдено',
  missing: 'Не найдено',
  error: 'Ошибка'
}

export function Diagnostics(): React.JSX.Element {
  const [report, setReport] = useState<DiagnosticsReport | null>(null)
  const [running, setRunning] = useState(true)
  const [failure, setFailure] = useState<string | null>(null)

  // Only async callbacks touch state here, so the first run can start from an effect.
  const load = useCallback(() => {
    return window.vesper.diagnostics
      .run()
      .then((r) => {
        setReport(r)
        setFailure(null)
      })
      .catch((err: unknown) => setFailure(err instanceof Error ? err.message : String(err)))
      .finally(() => setRunning(false))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const rerun = (): void => {
    setRunning(true)
    void load()
  }

  return (
    <section className="panel" aria-labelledby="diag-title">
      <div className="panel-head">
        <div>
          <h1 id="diag-title">Диагностика окружения</h1>
          <p className="muted">
            Vesper проверяет, что нужно для работы агента. Каждая строка — реальный запуск команды на
            этом компьютере.
          </p>
        </div>
        <button className="btn" onClick={rerun} disabled={running}>
          {running ? 'Проверяю…' : 'Проверить снова'}
        </button>
      </div>

      {failure && <p className="error-banner">Проверка не выполнилась: {failure}</p>}

      {report && (
        <>
          <ul className="checks" data-testid="checks">
            {report.checks.map((c) => (
              <li key={c.id} className={`check check-${c.status}`} data-testid={`check-${c.id}`}>
                <span className="dot" aria-hidden />
                <div className="check-body">
                  <div className="check-row">
                    <strong>{c.label}</strong>
                    <span className="check-status">
                      {STATUS_TEXT[c.status]}
                      {c.version ? ` · ${c.version}` : ''}
                    </span>
                  </div>
                  <div className="muted mono">{c.detail}</div>
                  {c.hint && <div className="hint">{c.hint}</div>}
                </div>
              </li>
            ))}
            <li className={`check check-${report.anthropicApiKeyInEnv ? 'ok' : 'missing'}`} data-testid="check-apikey">
              <span className="dot" aria-hidden />
              <div className="check-body">
                <div className="check-row">
                  <strong>ANTHROPIC_API_KEY в окружении</strong>
                  <span className="check-status">{report.anthropicApiKeyInEnv ? 'Задан' : 'Не задан'}</span>
                </div>
                <div className="muted">
                  Не обязателен, если ты вошёл в Claude Code через /login. Сам ключ приложение не показывает.
                </div>
              </div>
            </li>
          </ul>
          <p className="muted small mono">
            {report.platform}/{report.arch} · Electron {report.electronVersion} · Vesper {report.appVersion} ·{' '}
            {new Date(report.checkedAt).toLocaleTimeString()}
          </p>
        </>
      )}
    </section>
  )
}
