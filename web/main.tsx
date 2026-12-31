import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { brand } from '@shared/brand'
import { makeRouter } from './app/router'
import { openSession, session } from './lib/session'
import './styles/app.css'

document.title = brand.name
openSession()
sessionStorage.removeItem('reloaded')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={makeRouter()} />
  </StrictMode>,
)
if ('serviceWorker' in navigator && import.meta.env.PROD && !session.transport.virtual && !session.framed) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}
