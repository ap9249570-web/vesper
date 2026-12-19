export interface VoiceStatus {
  model: string
  downloaded: boolean
  loaded: boolean
  sizeLabel: string
}

export interface VoiceProgress {
  fraction: number | null
  file: string
}

export interface VoiceResult {
  text: string
  device: string
  ms: number
}
