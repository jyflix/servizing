import { Navigate, useLocation } from 'react-router'
import { useBase } from '@/app/base'

/** Messages name the join requests as a page of the flats. In the menu they have a line of their own, and that is the one to light up. */
export function ToRequests() {
  const base = useBase()
  const { search } = useLocation()
  return <Navigate to={`${base}/requests${search}`} replace />
}
