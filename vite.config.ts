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
  },
})
