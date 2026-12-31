type Part = string | false | null | undefined | 0
export const cx = (...parts: Part[]): string => parts.filter(Boolean).join(' ')
