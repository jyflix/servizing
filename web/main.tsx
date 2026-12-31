import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { brand } from '@shared/brand'
import { sameAgain } from './app/roles'
import { makeRouter } from './app/router'
import { openSession, session } from './lib/session'
import './styles/app.css'

/**
 * React listens for every kind of event there is. While anybody listens for `animationiteration`, the browser has to wake the page each
 * time a star has twinkled or a tree has swayed once: some fifteen times a second, for as long as the page is open. Nothing here asks for it.
 */
const listen = EventTarget.prototype.addEventListener
EventTarget.prototype.addEventListener = function (...args: Parameters<typeof listen>) {
  if (args[0] !== 'animationiteration') listen.apply(this, args)
}

document.title = brand.name
const box = document.getElementById('root')!
const root = createRoot(box)
openSession()

// The logo in index.html stands until there is something to read in its place.
const arriving = new MutationObserver(() => {
  if (!box.textContent) return
  arriving.disconnect()
  document.getElementById('arrival')?.remove()
})
arriving.observe(box, { childList: true, subtree: true, characterData: true })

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
  sameAgain()
  root.render(
    <StrictMode>
      <RouterProvider router={makeRouter()} />
    </StrictMode>,
  )
}
if ('serviceWorker' in navigator && import.meta.env.PROD && !__DEMO_BUILD__ && !session.framed) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}
