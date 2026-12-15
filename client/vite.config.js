import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
      // The public website is rendered by the API.
      '^/(school-management-software|school-erp-software|student-management-system|fee-management-system|attendance-management-system|examination-management-system|parent-portal|blog|media|site|robots\\.txt|sitemap\\.xml|favicon\\.ico)(/|\\?|$)': 'http://localhost:4000',
    },
  },
});
