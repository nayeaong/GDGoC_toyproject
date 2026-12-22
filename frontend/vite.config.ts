import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173, // 백엔드 CORS 허용 주소
    proxy: {
      // /api/v1/... 요청을 로컬 FastAPI 서버로 전달
      '/api': 'http://localhost:8000',
    },
  },
})
