import { describe, expect, it } from 'vitest'
import { appName } from './meta'

describe('pre-flight smoke test', () => {
  it('exports the app name', () => {
    expect(appName).toBe('Pulse')
  })
})
