import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, Square } from 'lucide-react'
import { useVesper } from '../state/store'

type Phase = 'idle' | 'recording' | 'working'

/** Decodes the recording and resamples it to 16 kHz mono, which is what Whisper takes. */
async function toPcm16k(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext()
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
    const frames = Math.max(1, Math.ceil(decoded.duration * 16_000))
    const off = new OfflineAudioContext(1, frames, 16_000)
    const src = off.createBufferSource()
    src.buffer = decoded
    src.connect(off.destination)
    src.start()
    return (await off.startRendering()).getChannelData(0)
  } finally {
    void ctx.close()
  }
}

/**
 * Speak instead of typing. The audio is recognised by Whisper on this computer (main process) and the
 * text lands in the input box, so it works the same for every model, local ones included.
 */
export function VoiceButton({ disabled }: { disabled?: boolean }): React.JSX.Element {
  const setDraft = useVesper((s) => s.setDraft)
  const [phase, setPhase] = useState<Phase>('idle')
  const [note, setNote] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; ctx: AudioContext; raf: number; timer: number } | null>(null)

  useEffect(() => window.vesper.voice.onProgress((p) => setNote(p.fraction == null ? 'Скачиваю модель…' : `Скачиваю модель: ${Math.round(p.fraction * 100)}%`)), [])

  useEffect(
    () => () => {
      const r = rec.current
      if (r) {
        cancelAnimationFrame(r.raf)
        clearInterval(r.timer)
        r.stream.getTracks().forEach((t) => t.stop())
        void r.ctx.close()
      }
    },
    []
  )

  const start = async (): Promise<void> => {
    setNote(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    } catch {
      setNote('Нет доступа к микрофону. Проверь, что он подключён и разрешён в настройках Windows.')
      return
    }
    const ctx = new AudioContext()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    ctx.createMediaStreamSource(stream).connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)
    const tick = (): void => {
      analyser.getByteTimeDomainData(buf)
      let peak = 0
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
      box.current?.style.setProperty('--lvl', (Math.min(1, peak / 64)).toFixed(3))
      if (rec.current) rec.current.raf = requestAnimationFrame(tick)
    }
    const chunks: Blob[] = []
    const recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    recorder.onstop = () => void finish(new Blob(chunks, { type: recorder.mimeType }))
    recorder.start()
    setSeconds(0)
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    rec.current = { recorder, stream, ctx, raf: requestAnimationFrame(tick), timer }
    setPhase('recording')
  }

  const stop = (): void => {
    const r = rec.current
    if (!r) return
    cancelAnimationFrame(r.raf)
    clearInterval(r.timer)
    r.recorder.stop()
    r.stream.getTracks().forEach((t) => t.stop())
    void r.ctx.close()
    rec.current = null
    box.current?.style.setProperty('--lvl', '0')
  }

  const finish = async (blob: Blob): Promise<void> => {
    setPhase('working')
    setNote('Распознаю…')
    try {
      const pcm = await toPcm16k(blob)
      if (pcm.length < 16_000 * 0.4) {
        setNote('Слишком коротко, скажи ещё раз.')
        return
      }
      const res = await window.vesper.voice.transcribe(pcm)
      if (!res) {
        setNote(null)
        return
      }
      if (!res.text) {
        setNote('Речь не распознана.')
        return
      }
      const cur = useVesper.getState().draft
      setDraft(cur.trim() ? `${cur.trimEnd()} ${res.text}` : res.text)
      setNote(null)
    } catch (e) {
      setNote(`Не получилось распознать: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPhase('idle')
    }
  }

  // Ctrl+M starts and stops recording from anywhere in the chat.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyM') {
        e.preventDefault()
        if (phase === 'recording') stop()
        else if (phase === 'idle' && !disabled) void start()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <div className={`voice ${phase}`} ref={box}>
      {note && <div className="voice-note">{note}</div>}
      {phase === 'recording' && (
        <span className="voice-time" aria-live="polite">
          <i className="voice-dot" />
          {mmss}
        </span>
      )}
      <button
        className="voice-btn"
        onClick={() => (phase === 'recording' ? stop() : phase === 'idle' ? void start() : undefined)}
        disabled={disabled || phase === 'working'}
        title={phase === 'recording' ? 'Закончить и распознать (Ctrl+M)' : 'Сказать голосом (Ctrl+M)'}
        data-testid="voice-btn"
      >
        <span className="voice-wave" aria-hidden />
        <span className="voice-wave w2" aria-hidden />
        {phase === 'recording' ? <Square size={13} fill="currentColor" /> : phase === 'working' ? <Loader2 size={15} className="spin" /> : <Mic size={16} />}
      </button>
    </div>
  )
}
