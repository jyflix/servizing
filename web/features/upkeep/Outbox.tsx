import { useOutbox } from './answers'

/** Sends the checks that wait on this phone for a signal, whichever page is open. Nothing to see. */
export function Outbox() {
  useOutbox()
  return null
}
