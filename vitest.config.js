import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src/'),
    },
  },
  define: {
    BROWSER_TYPE: JSON.stringify('chrome'),
  },
  test: {
    include: ['src/**/*.test.js'],
  },
});
