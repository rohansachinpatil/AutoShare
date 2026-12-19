import { defineConfig, loadEnv } from 'vite'
import type { PreviewServer, ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'

async function dispatchMiddleware(server: ViteDevServer | PreviewServer) {
  const {createHandler} = await import('./api/dispatch.mjs')
  const {getStore} = await import('./server/store.mjs')
  const demo=!process.env.VERCEL && !process.env.VITE_FIREBASE_PROJECT_ID && !process.env.DATABASE_URL
  const dispatch=createHandler(getStore,demo)
  server.middlewares.use('/api/dispatch', (req, res, next) => {
    Promise.resolve(dispatch(req,res)).catch(next)
  })
}

export default defineConfig(({mode}) => {
  Object.assign(process.env,loadEnv(mode,process.cwd(),['DATABASE_URL','VITE_FIREBASE_','APPROVED_DRIVERS']))
  return {
    plugins:[react(), {
      name:'autoshare-local-api',
      configureServer: dispatchMiddleware,
      configurePreviewServer: dispatchMiddleware
    }],
    server:{watch:{ignored:['**/.data/**']},fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.data/**']}}
  }
})
