import { useEffect, useState } from 'react'
import { Check, Download, ExternalLink, RefreshCw, Trash2 } from 'lucide-react'
import type { OllamaModel } from '@shared/agent'
import { useVesper } from '../state/store'

// Only models whose names and claims are on their publishers' pages; nothing here rates them against Claude.
const SUGGESTED = [
  {
    name: 'nemotron-3.5-lightning',
    title: 'Nemotron 3.5 Lightning',
    by: 'NVIDIA',
    note: '30B параметров, на токен работают 3B: быстрая. Контекст до 1M.',
    url: 'https://ollama.com/blog/nemotron-3-5-lightning'
  },
  {
    name: 'qwen3.5',
    title: 'Qwen 3.5',
    by: 'Alibaba',
    note: 'Её приводит в пример гайд Ollama для Claude Code.',
    url: 'https://docs.ollama.com/integrations/claude-code'
  }
]

const gb = (b: number): string => `${(b / 1024 ** 3).toFixed(1)} ГБ`
const errText = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

function Progress({ name }: { name: string }): React.JSX.Element | null {
  const p = useVesper((s) => s.ollama.pulls[name])
  if (!p || (p.done && !p.error)) return null
  if (p.error) return <div className="model-note bad-text">{p.error}</div>
  return (
    <div className="pull">
      <div className="pull-bar">
        <span style={{ width: `${Math.round((p.fraction ?? 0) * 100)}%` }} className={p.fraction === null ? 'indet' : ''} />
      </div>
      <span className="muted small">
        {p.status}
        {p.fraction !== null ? ` · ${Math.round(p.fraction * 100)}%` : ''}
      </span>
    </div>
  )
}

export function OllamaPane({ active, onPick }: { active: string | null; onPick(name: string): void }): React.JSX.Element {
  const { status, error, loading, pulls } = useVesper((s) => s.ollama)
  const loadOllama = useVesper((s) => s.loadOllama)
  const [custom, setCustom] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    void useVesper.getState().loadOllama()
  }, [])

  const pull = (name: string): void => {
    setActionError(null)
    window.vesper.agent.ollamaPull(name).catch((e: unknown) => setActionError(errText(e)))
  }
  const remove = (name: string): void => {
    setActionError(null)
    window.vesper.agent
      .ollamaDelete(name)
      .then((ok) => (ok ? loadOllama() : undefined))
      .catch((e: unknown) => setActionError(errText(e)))
  }

  if (!status && loading) return <div className="model-note">Ищу Ollama на этом компьютере…</div>
  if (error) return <div className="model-note bad-text">{error}</div>
  if (!status?.running)
    return (
      <div className="model-note col">
        <span>Ollama не запущена или не установлена. Она нужна, чтобы запускать модели прямо на твоём компьютере.</span>
        <span className="row-gap">
          <a className="btn btn-primary btn-sm" href="https://ollama.com/download" target="_blank" rel="noreferrer">
            <ExternalLink size={12} /> Скачать Ollama
          </a>
          <button className="btn btn-ghost btn-sm" onClick={() => void loadOllama()}>
            <RefreshCw size={12} className={loading ? 'spin' : ''} /> Проверить снова
          </button>
        </span>
      </div>
    )

  const have = new Set(status.models.map((m) => m.name.replace(/:latest$/, '')))
  return (
    <>
      <div className="model-menu-title">
        <span>На этом компьютере</span>
        <span className="plan-pill">Ollama {status.version}</span>
      </div>
      {status.models.length === 0 && <div className="model-note">Моделей пока нет. Скачай одну ниже.</div>}
      {status.models.map((m: OllamaModel, i) => (
        <div key={m.name} className={`model-item ${active === m.name ? 'active' : ''}`} style={{ animationDelay: `${i * 25}ms` }}>
          <button className="model-item-text as-btn" onClick={() => onPick(m.name)} disabled={m.tools === false || (m.contextSet !== null && m.contextSet < 32768)} data-testid="model-item">
            <span className="model-name">
              {m.name}
              {m.tools === false && <span className="model-tag warn">без инструментов</span>}
              {m.tools !== false && m.contextSet == null && (
                <span className="model-tag warn" title="В модели не задан контекст, и Ollama даст свой по умолчанию: на видеокартах до 24 ГБ это 4096 токенов. Агенту нужно от 32k, иначе запрос (около 18 тысяч токенов) не поместится.">
                  контекст по умолчанию
                </span>
              )}
              {m.contextSet != null && (
                <span className={`model-tag ${m.contextSet < 65536 ? 'warn' : ''}`} title="Контекст, заданный в самой модели. Агенту нужно от 64k.">
                  контекст {Math.round(m.contextSet / 1024)}k
                </span>
              )}
            </span>
            <span className="model-desc">{[m.parameters, m.quantization, gb(m.sizeBytes)].filter(Boolean).join(' · ')}</span>
          </button>
          {active === m.name && <Check size={14} />}
          <button className="icon-btn" title="Удалить с диска" onClick={() => remove(m.name)}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}

      <div className="model-menu-title">
        <span>Скачать</span>
      </div>
      {SUGGESTED.map((s) => (
        <div key={s.name} className="suggest">
          <div className="suggest-head">
            <span className="model-name">
              {s.title} <span className="muted small">· {s.by}</span>
            </span>
            {have.has(s.name) ? (
              <span className="pill pill-on">скачана</span>
            ) : (
              <button className="btn btn-primary btn-sm" disabled={Boolean(pulls[s.name] && !pulls[s.name]!.done)} onClick={() => pull(s.name)}>
                <Download size={12} /> Скачать
              </button>
            )}
          </div>
          <span className="model-desc">
            {s.note}{' '}
            <a href={s.url} target="_blank" rel="noreferrer">
              источник
            </a>
          </span>
          <Progress name={s.name} />
        </div>
      ))}
      <form
        className="suggest row-gap"
        onSubmit={(e) => {
          e.preventDefault()
          if (custom.trim()) pull(custom.trim())
        }}
      >
        <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="любая модель из ollama.com/library" />
        <button className="btn btn-sm" disabled={!custom.trim()}>
          <Download size={12} />
        </button>
      </form>
      {custom.trim() && <Progress name={custom.trim()} />}
      {actionError && <div className="model-note bad-text">{actionError}</div>}
      <div className="model-note muted">
        Агентом остаётся Claude Code, Ollama подставляет только модель. Нужна модель с поддержкой инструментов и контекстом от 64k. Локальные модели заметно слабее Opus и Fable в сложном коде.
      </div>
    </>
  )
}
