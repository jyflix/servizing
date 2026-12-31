import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { MotionConfig } from 'motion/react'
import './styles/app.css'
import { Gallery } from './dev/Gallery'
import { ApiProvider } from './lib/api'
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <ApiProvider><MemoryRouter><Gallery /></MemoryRouter></ApiProvider>
  </MotionConfig>,
)
