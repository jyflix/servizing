import { createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router'
import { session } from '@/lib/session'
import { Crash, NotFound, Root } from './Root'
import { JoinLink, Login, Setup } from './SignIn'
import { Splash } from './Shell'

type RoleModule = { default: React.ComponentType }
/** Each role is its own bundle: a guard's phone never downloads the accounts pages. */
const role = (path: string, load: () => Promise<RoleModule>): RouteObject => ({ path: `/${path}/*`, lazy: async () => ({ Component: (await load()).default }) })

const routes: RouteObject[] = [
  {
    element: <Root />,
    errorElement: <Crash />,
    hydrateFallbackElement: <Splash />,
    children: [
      { path: '/login', element: <Login /> },
      { path: '/join/:token', element: <JoinLink /> },
      { path: '/setup', element: <Setup /> },
      { path: '/demo', lazy: async () => ({ Component: (await import('@/demo/Stage')).Stage }) },
      role('resident', () => import('@/roles/resident')),
      role('guard', () => import('@/roles/guard')),
      role('crew', () => import('@/roles/crew')),
      role('supervisor', () => import('@/roles/supervisor')),
      role('desk', () => import('@/roles/desk')),
      role('accounts', () => import('@/roles/accounts')),
      role('admin', () => import('@/roles/admin')),
      role('hq', () => import('@/roles/hq')),
      ...(import.meta.env.DEV ? [{ path: '/gallery', lazy: async () => ({ Component: (await import('@/dev/Gallery')).Gallery }) }] : []),
      { path: '*', element: <NotFound /> },
    ],
  },
]

/** Phones on the demo stage and the static demo have no address bar of their own, so they keep their place in memory. */
export const makeRouter = () => (session.framed || session.transport.virtual ? createMemoryRouter(routes, { initialEntries: [session.framed ? '/' : '/demo'] }) : createBrowserRouter(routes))
