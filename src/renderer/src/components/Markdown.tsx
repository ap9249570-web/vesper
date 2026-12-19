import { memo, useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Copy } from 'lucide-react'
import { colorize, languageForFence } from '../editor/monaco'

function CodeBlock({ code, lang }: { code: string; lang: string }): React.JSX.Element {
  const [html, setHtml] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let alive = true
    colorize(code, languageForFence(lang)).then(
      (h) => alive && setHtml(h),
      () => alive && setHtml(null)
    )
    return () => {
      alive = false
    }
  }, [code, lang])
  const copy = (): void => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <div className="md-code">
      <div className="md-code-head">
        <span>{lang || 'текст'}</span>
        <button className="md-copy" onClick={copy} title="Копировать">
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Скопировано' : 'Копировать'}
        </button>
      </div>
      {/* colorize() escapes the source text; the HTML only adds token spans. */}
      {html !== null ? <pre dangerouslySetInnerHTML={{ __html: html }} /> : <pre>{code}</pre>}
    </div>
  )
}

export const Markdown = memo(function Markdown({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const raw = String(children ?? '')
            const match = /language-([\w+#-]+)/.exec(className ?? '')
            if (!match && !raw.includes('\n')) return <code className="md-inline">{children}</code>
            return <CodeBlock code={raw.replace(/\n$/, '')} lang={match?.[1] ?? ''} />
          },
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          )
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
})
