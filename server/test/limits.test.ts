import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { appRouter } from '../router'

type Json = z.core.JSONSchema.BaseSchema

/** A pattern that begins, ends and repeats nothing without an end, such as six digits. */
const endsByItself = (pattern: string) => /^\^.*\$$/.test(pattern) && !/[*+]|\{\d+,\}/.test(pattern)

/** Every field below this one that takes as much as anybody cares to send. */
function endless(field: Json, at: string, root: Json): string[] {
  if (field.$ref) return endless(root.$defs![field.$ref.split('/').at(-1)!]!, at, root)
  const below = [...(field.anyOf ?? []), ...(field.oneOf ?? []), ...(field.allOf ?? [])].flatMap((f) => endless(f, at, root))
  if (field.enum || field.const !== undefined) return below
  if (field.type === 'string' && field.maxLength === undefined && !endsByItself(field.pattern ?? '')) below.push(`${at}: text of any length`)
  if (field.type === 'number' || field.type === 'integer') {
    if (field.minimum === undefined && field.exclusiveMinimum === undefined) below.push(`${at}: a number as small as you like`)
    if (field.maximum === undefined && field.exclusiveMaximum === undefined) below.push(`${at}: a number as large as you like`)
  }
  if (field.type === 'array') {
    if (field.maxItems === undefined) below.push(`${at}: a list of any length`)
    below.push(...endless(field.items as Json, `${at}[]`, root))
  }
  for (const [name, f] of Object.entries(field.properties ?? {})) below.push(...endless(f as Json, `${at}.${name}`, root))
  if (typeof field.additionalProperties === 'object') below.push(...endless(field.additionalProperties, `${at}[any]`, root))
  return below
}

describe('what people send', () => {
  it('has a limit in every field of every procedure', () => {
    // Dates cannot be told apart here. The one rule for all of them is in core/trpc.ts.
    const procedures = Object.entries(appRouter._def.procedures as unknown as Record<string, { _def: { inputs: z.ZodType[] } }>)
    const found = procedures.flatMap(([name, { _def }]) =>
      _def.inputs.flatMap((input) => {
        const root = z.toJSONSchema(input, { io: 'input', unrepresentable: 'any' })
        return endless(root, name, root)
      }),
    )
    expect(procedures.length).toBeGreaterThan(200)
    expect(found).toEqual([])
  })
})
