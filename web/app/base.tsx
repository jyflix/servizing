import { createContext, use, type ReactNode } from 'react'

const BaseContext = createContext('')

/**
 * Feature pages are shared: the same complaint board serves the helpdesk at `/desk`, an admin at `/admin` and head office at
 * `/hq/society/<id>`. Build links with `useBase()`: `to={`${base}/complaints/${id}`}`.
 */
export const BaseProvider = ({ base, children }: { base: string; children: ReactNode }) => <BaseContext value={base}>{children}</BaseContext>
export const useBase = (): string => use(BaseContext)
