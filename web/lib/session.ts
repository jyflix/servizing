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
      token = seat.token
      if (host.transport) transport = host.transport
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
  if (token) h.authorization = `Bearer ${token}`
  if (societyId) h['x-society'] = societyId
  return h
}
