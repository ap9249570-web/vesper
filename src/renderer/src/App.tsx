import { Diagnostics } from './components/Diagnostics'

export function App(): React.JSX.Element {
  return (
    <div className="app">
      <header className="titlebar">
        <span className="brand">
          <span className="brand-mark" aria-hidden />
          Vesper
        </span>
        <span className="titlebar-meta">этап 0 · каркас</span>
      </header>
      <main className="content">
        <Diagnostics />
      </main>
    </div>
  )
}
