/// <reference types="vite/client" />
/** True in the static demo, where the whole backend runs inside the page. */
declare const __DEMO_BUILD__: boolean
declare module '*.wasm?url' {
  const url: string
  export default url
}
