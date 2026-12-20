import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    // W przeglądarce (GitHub Pages) program leży pod /Zero/ (ukośniki na początku i na końcu są ważne).
    // W Tauri (zmienna TAURI_ENV_PLATFORM ustawia sam Tauri) zasoby są w katalogu głównym, więc ścieżki względne.
    base: process.env.TAURI_ENV_PLATFORM ? './' : '/Zero/',
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
