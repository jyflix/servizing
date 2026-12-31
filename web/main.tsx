import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { brand } from '@shared/brand'
import { makeRouter } from './app/router'
import { openSession, session } from './lib/session'
import './styles/app.css'

document.title = brand.name
const root = createRoot(document.getElementById('root')!)
openSession()

if (__DEMO_BUILD__ && !session.framed) {
  // The static demo: start the server inside this page first, then open the stage.
  void import('./demo/Boot').then(({ Boot }) =>
    root.render(
      <Boot>
        {() => {
          openSession()
          return <RouterProvider router={makeRouter()} />
        }}
      </Boot>,
    ),
  )
} else {
  try {
    sessionStorage.removeItem('reloaded')
  } catch {
    /* private mode */
  }
  root.render(
    <StrictMode>
      <RouterProvider router={makeRouter()} />
    </StrictMode>,
  )
}
if ('serviceWorker' in navigator && import.meta.env.PROD && !__DEMO_BUILD__ && !session.framed) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}
