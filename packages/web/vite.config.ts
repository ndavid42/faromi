import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, so the prototype can be shared as a single page.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
});
