import { useCallback, useEffect, useState } from 'react'
import { useApi, useAct } from '@/lib/api'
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

/** Whether this phone will ring for the gate, and how to make it. */
export function usePush(pushKey: string | null | undefined) {
  const api = useApi()
  const save = useAct(api.me.subscribePush.mutationOptions(), { touch: ['me'], feel: 'none' })
  const drop = useAct(api.me.unsubscribePush.mutationOptions(), { touch: ['me'], feel: 'none' })
  const [state, setState] = useState<AlertState>('checking')
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Boolean(pushKey) && !session.transport.virtual && !session.framed

  const look = useCallback(async () => {
    if (!supported) return setState(isIos() && !isInstalled() && pushKey && !session.transport.virtual ? 'needs-install' : 'unsupported')
    if (Notification.permission === 'denied') return setState('blocked')
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    setState(sub && Notification.permission === 'granted' ? 'on' : 'off')
  }, [supported, pushKey])
  useEffect(() => void look(), [look])

  const turnOn = async () => {
    try {
      const allowed = await Notification.requestPermission()
      if (allowed !== 'granted') return void look()
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(pushKey!) })
      await save.run({ endpoint: sub.endpoint, p256dh: encode(sub.getKey('p256dh')), auth: encode(sub.getKey('auth')) })
    } catch {
      toast('This browser would not turn alerts on. Check its notification settings.', { tone: 'bad' })
    }
    void look()
  }
  const turnOff = async () => {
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
