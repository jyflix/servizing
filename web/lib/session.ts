/**
 * How this page reaches the API and who it speaks as.
 *
 * A normal browser uses an HttpOnly cookie and never sees its own token. A phone frame on the demo stage is one of several
 * people on one screen, so each frame carries its own token in memory instead.
 */
export interface Transport {
  fetch: (path: string, init?: RequestInit) => Promise<Response>
  /** No real server behind it: pictures must be fetched by hand rather than by an `<img>` address. */
  virtual: boolean
}

const http: Transport = {
  fetch: (path, init) => fetch(path, { credentials: 'same-origin', ...init }),
  virtual: false,
}

interface StageSeat {
  token: string
  persona: string
}
interface StageHost {
  transport?: Transport
  seats: Record<string, StageSeat>
}
declare global {
  interface Window {
    __stage?: StageHost
  }
}

/**
 * On the static demo the server lives in the page around this frame. Objects made there have another `Object` behind them, and
 * code that asks "is this a plain object?" says no, so dates would stay text. Reading the answer again here makes it ours.
 */
const ownAnswers =
  (fetch: Transport['fetch']): Transport['fetch'] =>
  async (path, init) => {
    const res = await fetch(path, init)
    if (res.headers.get('content-type')?.startsWith('text/event-stream')) return res
    return new Response(await res.arrayBuffer(), { status: res.status, headers: [...res.headers] })
  }

let transport: Transport = http
let token: string | null = null
let framed: string | null = null

/** Called once at start. Picks up the seat this frame was given, if it sits on a stage. */
export function openSession(): void {
  try {
    const host = window.parent !== window ? window.parent.__stage : undefined
    const seat = host?.seats[window.name]
    if (host && seat) {
      framed = seat.persona
      document.documentElement.dataset.seat = ''
      token = seat.token
      if (host.transport) transport = { ...host.transport, fetch: ownAnswers(host.transport.fetch) }
      return
    }
  } catch {
    /* a frame from another site: carry on as an ordinary page */
  }
  if (window.__stage?.transport) transport = window.__stage.transport
  if (transport.virtual) {
    try {
      token = localStorage.getItem('demo-token')
    } catch {
      /* private mode */
    }
  }
}

export const session = {
  get transport() {
    return transport
  },
  get token() {
    return token
  },
  /** The persona this frame plays on the stage, or null. */
  get framed() {
    return framed
  },
  /** After signing in. The cookie is already set; only cookie-less pages keep the token. */
  keep(next: string | null) {
    if (framed || transport.virtual) token = next
    if (transport.virtual && !framed) {
      try {
        if (next) localStorage.setItem('demo-token', next)
        else localStorage.removeItem('demo-token')
      } catch {
        /* private mode */
      }
    }
  },
}

export function authHeaders(societyId?: string | null): Record<string, string> {
  const h: Record<string, string> = {}
  // What we refuse is said in the language of the page.
  if (document.documentElement.lang === 'hi') h['x-lang'] = 'hi'
  if (token) h.authorization = `Bearer ${token}`
  if (societyId) h['x-society'] = societyId
  return h
}
