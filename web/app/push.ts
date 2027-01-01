import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { stopCalling, useCall } from '@/features/care/calling'
import { forgetHelpLines } from '@/features/care/NotSent'
import { useApi, useAct } from '@/lib/api'
import { sayHere } from '@/lib/i18n'
import { session } from '@/lib/session'
import { toast } from '@/lib/toast'

export type AlertState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on' | 'checking'

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const key = (b64: string) => {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
const encode = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '')

const facts = (sub: PushSubscription) => ({ endpoint: sub.endpoint, p256dh: encode(sub.getKey('p256dh')), auth: encode(sub.getKey('auth')) })
/** Alerts are sealed with the server's own key. After a move to a new database that key is another one, and an old line stays silent. */
const isOurs = (sub: PushSubscription, pushKey: string) => !sub.options.applicationServerKey || encode(sub.options.applicationServerKey) === pushKey.replace(/=+$/, '')
/**
 * Once in every visit the server hears which phone this is. It lets go of a phone when a second joining link is used or somebody's
 * number changes, and without this the phone would say that alerts are on and never ring again.
 */
let told = false

/** Whether this phone will ring for the gate, and how to make it. */
export function usePush(pushKey: string | null | undefined) {
  const api = useApi()
  const save = useAct(api.me.subscribePush.mutationOptions(), { touch: ['me'], feel: 'none', quiet: true, byItself: true })
  const drop = useAct(api.me.unsubscribePush.mutationOptions(), { touch: ['me'], feel: 'none' })
  const [state, setState] = useState<AlertState>('checking')
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Boolean(pushKey) && !session.transport.virtual && !session.framed

  const look = useCallback(async () => {
    if (!supported) return setState(isIos() && !isInstalled() && pushKey && !session.transport.virtual ? 'needs-install' : 'unsupported')
    if (Notification.permission === 'denied') return setState('blocked')
    const reg = await navigator.serviceWorker.getRegistration()
    let sub = await reg?.pushManager.getSubscription()
    if (!sub || Notification.permission !== 'granted') return setState('off')
    setState('on')
    if (told) return
    told = true
    if (!isOurs(sub, pushKey!)) {
      await sub.unsubscribe()
      sub = await reg!.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(pushKey!) }).catch(() => null)
      if (!sub) return setState('off')
    }
    await save.run(facts(sub))
  }, [supported, pushKey]) // eslint-disable-line react/exhaustive-deps
  useEffect(() => void look(), [look])

  const turnOn = async () => {
    try {
      const allowed = await Notification.requestPermission()
      if (allowed !== 'granted') return void look()
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(pushKey!) })
      told = true
      await save.run(facts(sub))
    } catch {
      toast(sayHere('This browser would not turn alerts on. Check its notification settings.', 'यह ब्राउज़र अलर्ट चालू नहीं कर पाया। इसकी नोटिफ़िकेशन सेटिंग देखें।'), { tone: 'bad' })
    }
    void look()
  }
  const turnOff = async () => {
    if (!supported) return
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      await drop.run({ endpoint: sub.endpoint })
      await sub.unsubscribe()
    }
    void look()
  }
  return { state, turnOn, turnOff, busy: save.busy }
}

/** Stands in every role's frame, so that the phone is known again whatever page it opens on. */
export function ThisPhone() {
  const { data } = useQuery(useApi().auth.status.queryOptions(undefined, { staleTime: Infinity }))
  usePush(data?.pushKey)
  return null
}

/** The address this very device is rung at, or null when it is not. */
export const ownEndpoint = async (): Promise<string | null> => {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
  return (await reg?.pushManager?.getSubscription())?.endpoint ?? null
}

/** Leaving silences the phone as well. Whoever signs in on it next must not hear about somebody else's flat. */
export function useSignOut() {
  const api = useApi()
  const { data } = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity }))
  const push = usePush(data?.pushKey)
  const [busy, setBusy] = useState(false)
  const unsent = useCall() !== null
  const [asked, ask] = useState(false)
  const logout = useAct(api.auth.logout.mutationOptions(), {
    feel: 'none',
    onDone: () => {
      session.keep(null)
      stopCalling()
      forgetHelpLines()
      window.location.assign('/login')
    },
  })
  const leave = async () => {
    setBusy(true)
    await push.turnOff().catch(() => {})
    await logout.run()
    setBusy(false)
  }
  return { busy, run: () => (unsent ? ask(true) : void leave()), /** For `StillUnsent`, which has to stand beside the button. */ still: { open: asked && unsent, busy, onClose: () => ask(false), onYes: () => void leave() } }
}
