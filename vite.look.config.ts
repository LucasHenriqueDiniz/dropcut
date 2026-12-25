import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The two directions of the new look, as a page of their own with made-up data.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist-look', rollupOptions: { input: 'look.html' } },
});
