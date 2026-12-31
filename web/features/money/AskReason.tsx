import { useState, type ReactNode } from 'react'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Confirm } from '@/ui/Sheet'
import { useRound } from './hooks'

interface Props {
  open: boolean
  onClose: () => void
  title: string
  body?: ReactNode
  yes: string
  busy?: boolean
  tone?: 'stop' | 'enamel' | 'go'
  /** Runs with the reason, trimmed and never empty. */
  onYes: (reason: string) => void
  label?: string
  hint?: string
  /** What people usually write, one tap away. */
  usual?: readonly string[]
  most?: number
  children?: ReactNode
}

/** For anything that takes money off an account: it asks first, and it asks why. Somebody will read the answer. */
export function AskReason(props: Props) {
  return <Ask key={useRound(props.open)} {...props} />
}

function Ask({ onYes, label = 'Why', hint, usual, most = 160, children, ...rest }: Props) {
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState(false)
  return (
    <Confirm
      {...rest}
      onYes={() => {
        if (reason.trim()) onYes(reason.trim())
        else setMissing(true)
      }}
    >
      <div className="mt-4 space-y-3">
        {children}
        {usual && <Chips label="Usual reasons" value={reason} onChange={setReason} options={usual.map((u) => ({ value: u, label: u }))} />}
        <Field label={label} hint={hint} error={missing && !reason.trim() ? 'Write a reason first.' : null}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={most} rows={2} autoFocus={!usual} />
        </Field>
      </div>
    </Confirm>
  )
}
