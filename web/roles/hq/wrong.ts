/** Puts the cursor in the first field that is wrong, in the middle of the screen: at its edge the bar with the button would hide what is wrong with it. */
export function showWrong(): void {
  const field = document.querySelector<HTMLElement>('main [aria-invalid="true"]')
  field?.focus({ preventScroll: true })
  field?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
