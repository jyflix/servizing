import type { ComponentType } from 'react'
import { session } from '@/lib/session'

/** Each role is its own bundle: a guard's phone never downloads the accounts pages. */
export const roles: Record<string, () => Promise<{ default: ComponentType }>> = {
  '/resident': () => import('@/roles/resident'),
  '/guard': () => import('@/roles/guard'),
  '/crew': () => import('@/roles/crew'),
  '/supervisor': () => import('@/roles/supervisor'),
  '/desk': () => import('@/roles/desk'),
  '/accounts': () => import('@/roles/accounts'),
  '/admin': () => import('@/roles/admin'),
  '/hq': () => import('@/roles/hq'),
}

/** What anybody may open: signing in and its neighbours. */
export const OPEN = /^\/(login|join|setup|demo)(\/|$)/
const LAST = 'last-home'

/** Whose pages this device showed last, for `sameAgain`. */
export function rememberHome(home: string): void {
  try {
    if (!session.framed) localStorage.setItem(LAST, home)
  } catch {
    /* storage is blocked */
  }
}

/**
 * The app opens at "/", and only the server knows who that is. It is nearly always the person of last time, so their pages are fetched
 * while the question is still on its way, and not after the answer. An address that names a role is fetched by the router itself.
 */
export function sameAgain(): void {
  const { pathname } = window.location
  if (session.framed || OPEN.test(pathname) || roles[`/${pathname.split('/')[1]}`]) return
  try {
    void roles[localStorage.getItem(LAST) ?? '']?.().catch(() => {})
  } catch {
    /* storage is blocked */
  }
}
