/** Stands in for a page nobody has written yet. A test makes sure none are left. */
export function Unbuilt({ name }: { name: string }) {
  return <p className="p-10 text-center text-ink-3">{name} is not built yet</p>
}
