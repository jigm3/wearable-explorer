// The normalized local data model. Every importer (Apple Health, WHOOP) produces a `Dataset`.
// Days and nights are keyed by the *local* calendar date the device recorded, so travel across
// time zones does not shift a night onto the wrong day.

export type SleepStage = 'awake' | 'light' | 'deep' | 'rem' | 'unspecified'

/** A contiguous stretch of one sleep stage. Offsets are minutes after the night's `inBedStart`. */
export interface StageSegment {
  stage: SleepStage
  start: number
  dur: number
}

export interface NightRecord {
  /** Local calendar date of the morning you woke up (YYYY-MM-DD). */
  date: string
  source: string
  /** Epoch ms. */
  inBedStart: number
  inBedEnd: number
  sleepOnset: number
  wakeTime: number
  /** Local clock time of sleep onset / wake, in hours. Onset after midnight is > 24 (e.g. 24.5 = 00:30). */
  onsetLocalH: number
  wakeLocalH: number
  inBedMin: number
  asleepMin: number
  awakeMin: number
  lightMin: number
  deepMin: number
  remMin: number
  unspecifiedMin: number
  /** Stage-by-stage timeline when the source provides it (Apple Watch). Empty for summary-only sources. */
  segments: StageSegment[]
  /** Apple Watch only: mean of the HRV (SDNN) samples taken between sleep onset and wake, and how many there were. */
  hrvSleep?: number
  hrvSleepN?: number
  /** Apple Watch only: mean heart rate between sleep onset and wake, and how many samples it is based on. */
  hrSleep?: number
  hrSleepN?: number
}

export interface DayRecord {
  /** Local calendar date (YYYY-MM-DD). */
  date: string
  steps?: number
  activeEnergyKcal?: number
  restingHr?: number
  hrv?: number
  hrAvg?: number
  hrMin?: number
  hrMax?: number
  vo2max?: number
  /** WHOOP recovery, 0–100 %. */
  recovery?: number
  /** WHOOP day strain, as exported. */
  strain?: number
  workoutMin: number
  workoutCount: number
}

export interface Workout {
  /** Local date the workout started. */
  date: string
  start: number
  end: number
  /** Local clock hour the workout started (e.g. 20.5 = 20:30). */
  startLocalH: number
  type: string
  durationMin: number
  energyKcal?: number
  avgHr?: number
  maxHr?: number
  strain?: number
  source: string
}

export interface EcgRecording {
  id: string
  recordedAt: string
  sampleRateHz: number
  lead: string
  unit: string
  /** Values in microvolts. */
  samples: number[]
  meta: Record<string, string>
}

export type HrvMethod = 'sdnn' | 'rmssd'

export interface Dataset {
  kind: 'apple' | 'whoop'
  /** True when the input was produced by this repo's synthetic generator. */
  synthetic: boolean
  label: string
  importedAt: string
  /** Apple Health reports HRV as SDNN; WHOOP reports RMSSD. The two are not interchangeable. */
  hrvMethod: HrvMethod
  days: DayRecord[]
  nights: NightRecord[]
  workouts: Workout[]
  ecgs: EcgRecording[]
  stats: ImportStats
}

export interface ImportStats {
  bytes: number
  elements: number
  recordsUsed: number
  sources: string[]
  firstDate?: string
  lastDate?: string
  durationMs: number
  notes: string[]
}

export interface ImportProgress {
  bytesRead: number
  totalBytes: number
  records: number
  phase: string
}
