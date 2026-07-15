import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react({
      // React Compiler needs react/compiler-runtime (React 19 only). Disable until upgrading to React 19.
      // babel: { plugins: [['babel-plugin-react-compiler']] },
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    force: true,
    include: ['@supabase/supabase-js', 'jspdf', 'jspdf-autotable'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (!id.includes('node_modules')) {
            return undefined;
          }
          if (id.includes('react-router')) {
            return 'router-vendor';
          }
          if (id.includes('recharts')) {
            return 'charts-vendor';
          }
          if (id.includes('@supabase')) {
            return 'supabase-vendor';
          }
          if (id.includes('jspdf') || id.includes('pdf-lib')) {
            return 'pdf-vendor';
          }
          if (id.includes('write-excel-file')) {
            return 'excel-vendor';
          }
          if (
            id.includes('clsx') ||
            id.includes('tailwind-merge') ||
            id.includes('class-variance-authority')
          ) {
            return 'utils-vendor';
          }
          // Let Rollup split remaining dependencies by usage so cold-start doesn't load a single giant vendor bundle.
          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 1500, // Increased limit since we're splitting chunks better
  },
  test: {
    globals: false,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
