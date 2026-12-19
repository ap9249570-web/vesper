import { useEffect, useState } from 'react'
import type { SettingsInfo } from '@shared/ipc'

export function Settings(): React.JSX.Element {
  const [info, setInfo] = useState<SettingsInfo | null>(null)
  const [key, setKey] = useState('')
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    void window.vesper.settings.get().then(setInfo)
  }, [])

  const save = async (value: string | null): Promise<void> => {
    try {
      await window.vesper.settings.setApiKey(value)
      setKey('')
      setInfo(await window.vesper.settings.get())
      setNote(value ? 'Ключ сохранён в зашифрованном виде. Применится к новым сессиям.' : 'Ключ удалён. Новые сессии используют вход Claude Code.')
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className="panel">
      <h1>Настройки</h1>
      <h2 className="sub">Авторизация Claude</h2>
      <p className="muted">
        По умолчанию Vesper использует твой вход в Claude Code (<span className="mono">claude</span>, затем{' '}
        <span className="mono">/login</span>). Vesper не видит и не хранит токены этого входа. Вместо него можно задать
        API-ключ из Claude Console: тогда оплата идёт по API.
      </p>
      {info && (
        <p data-testid="apikey-state">
          API-ключ: <strong>{info.hasApiKey ? 'сохранён' : 'не задан'}</strong>
          {!info.encryptionAvailable && ' · системное шифрование недоступно, сохранить ключ нельзя'}
        </p>
      )}
      <div className="row">
        <input
          type="password"
          className="input"
          placeholder="sk-ant-…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          disabled={!info?.encryptionAvailable}
        />
        <button className="btn" disabled={!key.trim()} onClick={() => void save(key)}>
          Сохранить
        </button>
        {info?.hasApiKey && (
          <button className="btn btn-ghost" onClick={() => void save(null)}>
            Удалить
          </button>
        )}
      </div>
      {note && <p className="muted small">{note}</p>}
    </section>
  )
}
