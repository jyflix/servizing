/**
 * A colour for day and one for night, for styles written in code. In stylesheets use `light-dark()`: the build makes it work on phones
 * from before 2024, but it cannot see into code, and there an unknown colour is no colour at all, or black in a drawing.
 * `--day` and `--night` are switched together with the scheme in app.css: one of them is empty, and the other lets its colour through.
 */
export const dayNight = (day: string, night: string): string => `var(--day, ${day}) var(--night, ${night})`
