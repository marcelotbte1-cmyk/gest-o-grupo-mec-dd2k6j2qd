/// <reference types="vite/client" />

declare module '*/package.json' {
  export const version: string
  const pkg: {
    name: string
    version: string
    [key: string]: any
  }
  export default pkg
}

declare const __BUILD_TIME__: string | undefined
