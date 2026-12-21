/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Default build: one self-contained index.html, which Apps Script serves (npm run build:gas).
// `--mode pages` builds the demo site for GitHub Pages: normal files, in-browser image reading.
export default defineConfig(({ mode }) => ({
  root: 'frontend',
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  plugins: mode === 'pages' ? [react()] : [react(), viteSingleFile()],
  publicDir: mode === 'pages' || mode === 'development' ? 'public' : false,
  test: { root: '.', include: ['tests/**/*.test.ts'] },
}))
