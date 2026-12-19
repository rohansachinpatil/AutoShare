import { defineConfig, loadEnv } from 'vite'
import type { PreviewServer, ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'

async function dispatchMiddleware(server: ViteDevServer | PreviewServer) {
  const {default: dispatch} = await import('./api/dispatch.mjs')
  server.middlewares.use('/api/dispatch', (req, res, next) => {
    Promise.resolve(dispatch(req,res)).catch(next)
  })
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), 'DATABASE_URL')
  if (env.DATABASE_URL) process.env.DATABASE_URL = env.DATABASE_URL
  return {
    plugins:[react(), {
      name:'autoshare-local-api',
      configureServer: dispatchMiddleware,
      configurePreviewServer: dispatchMiddleware
    }],
    server:{watch:{ignored:['**/.data/**']},fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.data/**']}}
  }
})
