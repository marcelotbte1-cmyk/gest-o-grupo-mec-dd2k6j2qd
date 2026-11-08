import { describe, it, expect } from 'vitest'
import {
  normalizarNumeroWhatsApp,
  extrairNumerosWhatsApp,
  validarCampoWhatsAppCadastros,
} from './whatsappMetasHelper'

describe('whatsappMetasHelper', () => {
  it('normaliza número fixo de 10 dígitos adicionando DDI 55', () => {
    const res = normalizarNumeroWhatsApp('1234321004')
    expect(res.valido).toBe(true)
    expect(res.waPhone).toBe('551234321004')
    expect(res.rawDigits).toBe('1234321004')
  })

  it('normaliza número celular de 11 dígitos adicionando DDI 55', () => {
    const res = normalizarNumeroWhatsApp('(12) 98866-1305')
    expect(res.valido).toBe(true)
    expect(res.waPhone).toBe('5512988661305')
    expect(res.rawDigits).toBe('12988661305')
  })

  it('mantém número já com DDI 55 (12 e 13 dígitos)', () => {
    const res12 = normalizarNumeroWhatsApp('551234321004')
    expect(res12.valido).toBe(true)
    expect(res12.waPhone).toBe('551234321004')

    const res13 = normalizarNumeroWhatsApp('+55 (12) 98866-1305')
    expect(res13.valido).toBe(true)
    expect(res13.waPhone).toBe('5512988661305')
  })

  it('marca número com menos de 10 dígitos como inválido (menos_10_digitos)', () => {
    const res = normalizarNumeroWhatsApp('12345678')
    expect(res.valido).toBe(false)
    expect(res.motivoInvalido).toBe('menos_10_digitos')
  })

  it('marca número com mais de 13 dígitos como inválido (mais_13_digitos)', () => {
    // Exemplo do bug relatado: concatenação dos 2 números '123432100412988661305' (21 dígitos)
    const res = normalizarNumeroWhatsApp('123432100412988661305')
    expect(res.valido).toBe(false)
    expect(res.motivoInvalido).toBe('mais_13_digitos')
  })

  it('extrai múltiplos números separados por vírgula corretamente (caso L01)', () => {
    const campo = '1234321004, 12988661305'
    const extraidos = extrairNumerosWhatsApp(campo)
    expect(extraidos).toHaveLength(2)
    expect(extraidos[0].valido).toBe(true)
    expect(extraidos[0].waPhone).toBe('551234321004')
    expect(extraidos[1].valido).toBe(true)
    expect(extraidos[1].waPhone).toBe('5512988661305')
  })

  it('retorna lista vazia para campo vazio ou nulo', () => {
    expect(extrairNumerosWhatsApp('')).toEqual([])
    expect(extrairNumerosWhatsApp(null)).toEqual([])
    expect(extrairNumerosWhatsApp(undefined)).toEqual([])
    expect(extrairNumerosWhatsApp('   ')).toEqual([])
  })

  it('valida campo com alerta para números curtos', () => {
    const validacao = validarCampoWhatsAppCadastros('12988880330, 12345')
    expect(validacao.temNumeros).toBe(true)
    expect(validacao.numerosValidos).toHaveLength(1)
    expect(validacao.numerosCurtos).toEqual(['12345'])
    expect(validacao.numerosInvalidos).toEqual([])
  })

  it('formata mensagem de loja só-MeC (ex: L01) com Meta MeC, Realizado e Atingimento Meta MeC — SEM Meta Total e sem bloco Cacau', async () => {
    const { formatarMensagemWhatsAppMetas } = await import('./whatsappMetasHelper')
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      ano: 2026,
      distribuicaoDiaria: [
        {
          meta_mec_dia: 200000,
          realizado_faturamento_dia: 75000,
        },
        {
          meta_mec_dia: 220000,
          realizado_faturamento_dia: 75000,
        },
      ],
    })

    expect(res.metaMec).toBe(420000)
    expect(res.metaCacau).toBe(0)
    expect(res.realizado).toBe(150000)
    expect(res.atingimentoMecPct).toBeCloseTo((150000 / 420000) * 100, 2)
    expect(res.atingimentoCacauPct).toBeNull()

    expect(res.texto).toContain('*Resumo de Metas — Loja 01 (Cacau Show Taubaté Shopping)*')
    expect(res.texto).toContain('Competência: Novembro/2026')
    expect(res.texto).toContain('• *Total da Meta MeC:* R$')
    expect(res.texto).toContain('• *Realizado:* R$')
    expect(res.texto).toContain('• *Atingimento Meta MeC:* 35.7%')
    // NÃO DEVE CONTER Meta Total nem o bloco Cacau
    expect(res.texto).not.toContain('Meta Total')
    expect(res.texto).not.toContain('Meta Cacau')
    expect(res.texto).not.toContain('Atingimento Meta Cacau')
    expect(res.texto).toContain('_Acompanhamento gerado pelo Gestão Grupo MeC_')
  })

  it('formata mensagem de loja só-Cacau com apenas bloco Cacau e Realizado — SEM Meta Total e sem bloco MeC', async () => {
    const { formatarMensagemWhatsAppMetas } = await import('./whatsappMetasHelper')
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 02',
      lojaNome: 'Cacau Show Centro I',
      mesNome: 'Novembro',
      ano: 2026,
      distribuicaoDiaria: [
        {
          meta_cacau_dia: 300000,
          realizado_faturamento_dia: 90000,
        },
      ],
    })

    expect(res.metaMec).toBe(0)
    expect(res.metaCacau).toBe(300000)
    expect(res.realizado).toBe(90000)
    expect(res.atingimentoCacauPct).toBe(30)
    expect(res.atingimentoMecPct).toBeNull()

    expect(res.texto).toContain('• *Total da Meta Cacau:* R$')
    expect(res.texto).toContain('• *Realizado:* R$')
    expect(res.texto).toContain('• *Atingimento Meta Cacau:* 30.0%')
    expect(res.texto).not.toContain('Meta Total')
    expect(res.texto).not.toContain('Meta MeC')
    expect(res.texto).not.toContain('Atingimento Meta MeC')
  })

  it('calcula atingimentos individuais independentes quando ambas as metas existirem — SEM somatório Meta Total', async () => {
    const { formatarMensagemWhatsAppMetas } = await import('./whatsappMetasHelper')
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      ano: 2026,
      distribuicaoDiaria: [
        {
          meta_mec_dia: 10000,
          meta_cacau_dia: 20000,
          realizado_faturamento_dia: 5000,
        },
      ],
    })

    expect(res.metaMec).toBe(10000)
    expect(res.metaCacau).toBe(20000)
    expect(res.realizado).toBe(5000)
    expect(res.atingimentoMecPct).toBe(50)
    expect(res.atingimentoCacauPct).toBe(25)

    expect(res.texto).toContain('• *Total da Meta MeC:*')
    expect(res.texto).toContain('• *Total da Meta Cacau:*')
    expect(res.texto).toContain('• *Realizado:*')
    expect(res.texto).toContain('• *Atingimento Meta MeC:* 50.0%')
    expect(res.texto).toContain('• *Atingimento Meta Cacau:* 25.0%')
    expect(res.texto).not.toContain('Meta Total')
  })

  it('usa fallback de metaMensal e omite bloco com meta zero/inexistente', async () => {
    const { formatarMensagemWhatsAppMetas } = await import('./whatsappMetasHelper')
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      ano: 2026,
      distribuicaoDiaria: [],
      metaMensal: {
        meta_mec: 420000,
        meta_cacau: 0,
      },
    })

    expect(res.metaMec).toBe(420000)
    expect(res.metaCacau).toBe(0)
    expect(res.realizado).toBe(0)
    expect(res.atingimentoMecPct).toBe(0)
    expect(res.atingimentoCacauPct).toBeNull()

    expect(res.texto).toContain('• *Total da Meta MeC:*')
    expect(res.texto).toContain('• *Realizado:* R$ 0,00')
    expect(res.texto).toContain('• *Atingimento Meta MeC:* 0.0%')
    // Omitiu completamente Cacau e Meta Total
    expect(res.texto).not.toContain('Meta Total')
    expect(res.texto).not.toContain('Meta Cacau')
    expect(res.texto).not.toContain('R$ 0,00')
  })

  it('não divide por zero e não exibe % de atingimento quando a meta for 0', async () => {
    const { formatarMensagemWhatsAppMetas } = await import('./whatsappMetasHelper')
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 04',
      lojaNome: 'Havaianas Taubaté',
      mesNome: 'Janeiro',
      ano: 2026,
      distribuicaoDiaria: [
        {
          realizado_faturamento_dia: 10000,
        },
      ],
      metaMensal: null,
    })

    expect(res.metaMec).toBe(0)
    expect(res.metaCacau).toBe(0)
    expect(res.realizado).toBe(10000)
    expect(res.atingimentoMecPct).toBeNull()
    expect(res.atingimentoCacauPct).toBeNull()

    expect(res.texto).toContain('• *Realizado:*')
    // Ambas as metas zeradas: omite linhas de meta e linhas de atingimento
    expect(res.texto).not.toContain('Meta Total')
    expect(res.texto).not.toContain('Total da Meta MeC')
    expect(res.texto).not.toContain('Total da Meta Cacau')
    expect(res.texto).not.toContain('Atingimento')
  })
})
