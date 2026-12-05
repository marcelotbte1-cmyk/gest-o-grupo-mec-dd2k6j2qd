/// <reference types="vite/client" />

declare module 'resumo-contabilidade-types' {
  export interface ItemResumoAtestado {
    data: string // 'yyyy-mm-dd'
    tipo?: string
    dias: number
  }
  export interface ItemResumoFalta {
    data: string // 'yyyy-mm-dd'
    dias: number
  }
}
