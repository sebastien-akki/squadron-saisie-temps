import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Squadron panels load plain files from the extension folder: one classic script and one stylesheet, no module, no chunk.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': resolve(__dirname, 'src/shared') } },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: resolve(__dirname, '../panel'),
    emptyOutDir: false,
    cssCodeSplit: false,
    lib: { entry: resolve(__dirname, 'src/main.tsx'), name: 'SaisieTemps', formats: ['iife'], fileName: () => 'panel.js' },
    rollupOptions: { output: { assetFileNames: 'panel[extname]' } }
  }
})
