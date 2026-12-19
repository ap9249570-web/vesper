import { useEffect, useState } from 'react'
import { Check, LogIn, RefreshCw } from 'lucide-react'
import { useVesper } from '../state/store'
import { purposeChips } from './model-notes'

export function GeminiPane({ active, onPick }: { active: string | null; onPick(model: string): void }): React.JSX.Element {
  const { info, error, loading } = useVesper((s) => s.gemini)
  const loadGemini = useVesper((s) => s.loadGemini)
  const [busy, setBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  useEffect(() => {
    const g = useVesper.getState().gemini
    if (!g.info && !g.loading) void useVesper.getState().loadGemini()
  }, [])

  const login = async (): Promise<void> => {
    setBusy(true)
    setLoginError(null)
    try {
      await window.vesper.agent.geminiLogin()
      await loadGemini()
    } catch (e) {
      setLoginError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="model-menu-title">
        <span>Gemini CLI</span>
        {info?.signedIn ? <span className="plan-pill">вход выполнен</span> : loading ? <RefreshCw size={11} className="spin" /> : null}
      </div>
      {loading && !info && <div className="model-note">Спрашиваю Gemini CLI…</div>}
      {error && <div className="model-note bad-text">{error}</div>}
      {info && !info.signedIn && (
        <div className="model-note">
          Нет входа в Gemini.
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void login()} data-testid="gemini-login">
            {busy ? <RefreshCw size={12} className="spin" /> : <LogIn size={12} />} {busy ? 'Жду браузер…' : 'Войти через Google'}
          </button>
          {loginError && <span className="bad-text">{loginError}</span>}
        </div>
      )}
      {info?.signedIn && info.models.length === 0 && (
        <button className={`model-item ${active === '' ? 'active' : ''}`} onClick={() => onPick('')} data-testid="model-item">
          <span className="model-item-text">
            <span className="model-name">Gemini (по умолчанию)</span>
            <span className="model-desc">Модель выбирает сам Gemini CLI.</span>
          </span>
          {active === '' && <Check size={14} />}
        </button>
      )}
      {info?.models.map((m, i) => (
        <button key={m.value} className={`model-item ${active === m.value ? 'active' : ''}`} style={{ animationDelay: `${i * 25}ms` }} onClick={() => onPick(m.value)} data-testid="model-item">
          <span className="model-item-text">
            <span className="model-name">{m.displayName}</span>
            {m.description && <span className="model-desc">{m.description}</span>}
            {purposeChips(m.description).length > 0 && (
              <span className="use-for">
                {purposeChips(m.description).map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </span>
            )}
          </span>
          {active === m.value && <Check size={14} />}
        </button>
      ))}
      <div className="model-note muted">Gemini работает через официальный Gemini CLI и спрашивает разрешение на действия так же, как Claude.</div>
    </>
  )
}
