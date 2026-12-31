import { Button } from '@/ui/Button'
import { useUpkeepWords } from './words'

/** The rest of a long list, a stretch at a time: a phone that has to draw three hundred rows at once does not answer to a finger. */
export function MoreRows({ shown, total, step, onMore, className }: { shown: number; total: number; step: number; onMore: (shown: number) => void; className?: string }) {
  const { t } = useUpkeepWords()
  if (total <= shown) return null
  const next = Math.min(step, total - shown)
  return (
    <Button tone="ghost" full className={className} onClick={() => onMore(shown + step)}>
      {next === total - shown ? t(`Show all ${total}`, `सभी ${total} दिखाएं`) : t(`Show ${next} more of ${total}`, `${total} में से ${next} और दिखाएं`)}
    </Button>
  )
}
