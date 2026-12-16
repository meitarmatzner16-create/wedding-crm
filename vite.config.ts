/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Default build: one self-contained index.html, which Apps Script serves (npm run build:gas).
// `--mode pages` builds the demo site for GitHub Pages: normal files, in-browser image reading.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'pages' ? [react()] : [react(), viteSingleFile()],
  publicDir: mode === 'pages' || mode === 'development' ? 'public' : false,
  test: { include: ['tests/**/*.test.ts'] },
}))
