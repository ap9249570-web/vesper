import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { VoiceStatus } from '@shared/voice'

type Transformers = typeof import('@huggingface/transformers')
type Transcriber = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>

/** Whisper small: multilingual (Russian, Ukrainian and others), about 250 MB in its quantized form. */
export const VOICE_MODEL = 'onnx-community/whisper-small'
const SIZE_LABEL = 'около 250 МБ'

let lib: Promise<Transformers> | null = null
const loadLib = (): Promise<Transformers> => (lib ??= import('@huggingface/transformers'))

let transcriber: Promise<{ run: Transcriber; device: string }> | null = null

export function voiceCacheDir(): string {
  return join(app.getPath('userData'), 'voice-models')
}

/** True once the model files are on disk, so the first use needs no download. */
function downloaded(): boolean {
  const dir = join(voiceCacheDir(), ...VOICE_MODEL.split('/'))
  if (!existsSync(dir)) return false
  const onnx = join(dir, 'onnx')
  return existsSync(onnx) && readdirSync(onnx).some((f) => f.endsWith('.onnx'))
}

export function voiceStatus(): VoiceStatus {
  return { model: VOICE_MODEL, downloaded: downloaded(), loaded: transcriber !== null, sizeLabel: SIZE_LABEL }
}

/** Loads Whisper once, on the CPU with 8-bit weights: fast enough on a laptop and fully offline after download. */
export function loadTranscriber(onProgress: (fraction: number | null, file: string) => void): Promise<{ run: Transcriber; device: string }> {
  transcriber ??= (async () => {
    const { pipeline, env } = await loadLib()
    env.cacheDir = voiceCacheDir()
    env.allowRemoteModels = true
    const run = (await pipeline('automatic-speech-recognition', VOICE_MODEL, {
      device: 'cpu',
      dtype: 'q8',
      progress_callback: (p: { status?: string; file?: string; progress?: number }) => {
        if (p.status === 'progress') onProgress(typeof p.progress === 'number' ? p.progress / 100 : null, p.file ?? '')
      }
    } as never)) as unknown as Transcriber
    return { run, device: 'cpu' }
  })().catch((e: unknown) => {
    transcriber = null
    throw e
  })
  return transcriber
}

/** 16 kHz mono PCM in, text out. Language is detected by Whisper itself (Russian and Ukrainian both work). */
export async function transcribe(pcm: Float32Array, onProgress: (fraction: number | null, file: string) => void): Promise<{ text: string; device: string; ms: number }> {
  const t = await loadTranscriber(onProgress)
  const started = Date.now()
  const out = await t.run(pcm, { task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 })
  const text = (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).trim()
  return { text, device: t.device, ms: Date.now() - started }
}
