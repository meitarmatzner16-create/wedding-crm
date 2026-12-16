/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained index.html: Apps Script serves the app from a single HTML file
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  test: { include: ['tests/**/*.test.ts'] },
})
