import { createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router'
import { session } from '@/lib/session'
import { Crash, NotFound, Root } from './Root'
import { roles } from './roles'
import { JoinLink, Login, Setup } from './SignIn'
import { Splash } from './Shell'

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
      ...Object.entries(roles).map(([home, load]): RouteObject => ({ path: `${home}/*`, lazy: async () => ({ Component: (await load()).default }) })),
      ...(import.meta.env.DEV ? [{ path: '/gallery', lazy: async () => ({ Component: (await import('@/dev/Gallery')).Gallery }) }] : []),
      { path: '*', element: <NotFound /> },
    ],
  },
]

/** Phones on the demo stage and the static demo have no address bar of their own, so they keep their place in memory. */
export const makeRouter = () => (session.framed || session.transport.virtual ? createMemoryRouter(routes, { initialEntries: [session.framed ? '/' : '/demo'] }) : createBrowserRouter(routes))
