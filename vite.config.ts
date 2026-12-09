/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { PAGES_BASE } from './pages-base.ts'
import { serviceWorker } from './build/serviceWorker.ts'

// https://vite.dev/config/
export default defineConfig({
  base: PAGES_BASE,
  plugins: [react(), serviceWorker()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      // The analysis code: experiment design and statistics, pattern statistics, ECG beat detection.
      include: ['src/experiment/**', 'src/stats/**', 'src/ecg/**'],
      reporter: ['text', 'json-summary'],
      thresholds: { statements: 85, branches: 85, functions: 85, lines: 85 },
    },
  },
})
