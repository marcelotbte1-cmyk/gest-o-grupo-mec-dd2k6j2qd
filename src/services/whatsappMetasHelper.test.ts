import { describe, it, expect } from 'vitest'
import {
  normalizarNumeroWhatsApp,
  extrairNumerosWhatsApp,
  validarCampoWhatsAppCadastros,
  formatarMensagemWhatsAppMetas,
  extrairMetasDia,
  extrairMetaDiaRef,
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

  it('extrai metas diárias respeitando os perfis de loja', () => {
    // Cacau Show com MeC e Cacau
    expect(
      extrairMetasDia({ meta_mec_dia: 10000, meta_cacau_dia: 8000 }, 'L01', 'Cacau Show'),
    ).toEqual({ metaMecDia: 10000, metaCacauDia: 8000 })

    // Cacau Show com apenas Cacau
    expect(
      extrairMetasDia({ meta_mec_dia: 0, meta_cacau_dia: 8000 }, 'L02', 'Cacau Show Centro'),
    ).toEqual({ metaMecDia: 0, metaCacauDia: 8000 })

    // Pingo Doce
    expect(extrairMetasDia({ meta_1_dia: 5000, meta_2_dia: 6000 }, 'L06', 'Pingo Doce')).toEqual({
      metaMecDia: 5000,
      metaCacauDia: 0,
    })

    // Havaianas
    expect(extrairMetasDia({ meta_pe_dia: 3000, meta_1_dia: 4000 }, 'L04', 'Havaianas')).toEqual({
      metaMecDia: 4000,
      metaCacauDia: 0,
    })

    // extrairMetaDiaRef de compatibilidade
    expect(
      extrairMetaDiaRef({ meta_mec_dia: 10000, meta_cacau_dia: 8000 }, 'L01', 'Cacau Show'),
    ).toBe(10000)
    expect(
      extrairMetaDiaRef({ meta_mec_dia: 0, meta_cacau_dia: 8000 }, 'L02', 'Cacau Show Centro'),
    ).toBe(8000)
  })

  it('MENSAGEM PRÉ-MÊS L01 (realizado zero): tabela só com metas diárias e sem Realizado/Atingimentos zerados', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      mesNum: 11,
      ano: 2026,
      distribuicaoDiaria: [
        {
          dia_mes: 1,
          meta_mec_dia: 12500,
          meta_cacau_dia: 11000,
          realizado_faturamento_dia: 0,
        },
        {
          dia_mes: 2,
          meta_mec_dia: 10000,
          meta_cacau_dia: 9000,
          realizado_faturamento_dia: 0,
        },
        // Dias restantes do mês sem meta cadastrada ainda
      ],
    })

    expect(res.metaMec).toBe(22500)
    expect(res.metaCacau).toBe(20000)
    expect(res.realizado).toBe(0)

    // Cabeçalho e resumo
    expect(res.texto).toContain('*Resumo de Metas — Loja 01 (Cacau Show Taubaté Shopping)*')
    expect(res.texto).toContain('Competência: Novembro/2026')
    expect(res.texto).toContain('• *Total da Meta MeC:* R$')
    expect(res.texto).toContain('• *Total da Meta Cacau:* R$')

    // CRITÉRIO DE ACEITAÇÃO 1: NÃO DEVE CONTER Realizado: R$ 0,00 nem Atingimentos 0.0%
    expect(res.texto).not.toContain('Realizado: R$')
    expect(res.texto).not.toContain('Realizado:')
    expect(res.texto).not.toContain('Atingimento Meta MeC')
    expect(res.texto).not.toContain('Atingimento Meta Cacau')
    expect(res.texto).not.toContain('0.0%')
    expect(res.texto).not.toContain('Meta Total')

    // CRITÉRIO DE ACEITAÇÃO 2: Tabela diária mostra somente as metas do dia sem colunas Real e %
    expect(res.texto).toContain('*Distribuição Diária:*')
    expect(res.texto).toContain('*01/11 — Meta MeC R$ 12.500,00 — Meta Cacau R$ 11.000,00*')
    expect(res.texto).toContain('*02/11 — Meta MeC R$ 10.000,00 — Meta Cacau R$ 9.000,00*')
    expect(res.texto).toContain('*30/11 — Meta MeC R$ 0,00 — Meta Cacau R$ 0,00*')

    // Nenhuma coluna Real ou % na tabela
    expect(res.texto).not.toContain('Real R$')
    expect(res.texto).not.toContain('— —*')

    // CRITÉRIO DE ACEITAÇÃO 3: Linha final Total da tabela
    expect(res.texto).toContain('*Total — Meta MeC R$ 22.500,00 — Meta Cacau R$ 20.000,00*')

    // Rodapé
    expect(res.texto).toContain('_Acompanhamento gerado pelo Gestão Grupo MeC_')
  })

  it('MENSAGEM PRÉ-MÊS loja só-MeC: exibe apenas Meta MeC na tabela e no resumo', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      mesNum: 11,
      ano: 2026,
      distribuicaoDiaria: [
        {
          dia_mes: 1,
          meta_mec_dia: 12500,
          meta_cacau_dia: 0,
          realizado_faturamento_dia: 0,
        },
        {
          dia_mes: 2,
          meta_mec_dia: 10000,
          meta_cacau_dia: 0,
          realizado_faturamento_dia: 0,
        },
      ],
    })

    expect(res.metaMec).toBe(22500)
    expect(res.metaCacau).toBe(0)
    expect(res.realizado).toBe(0)

    expect(res.texto).toContain('• *Total da Meta MeC:* R$')
    expect(res.texto).not.toContain('• *Total da Meta Cacau:*')
    expect(res.texto).not.toContain('Realizado')
    expect(res.texto).not.toContain('Atingimento')

    // Linhas diárias e total mostram apenas Meta MeC
    expect(res.texto).toContain('*01/11 — Meta MeC R$ 12.500,00*')
    expect(res.texto).toContain('*02/11 — Meta MeC R$ 10.000,00*')
    expect(res.texto).not.toContain('Meta Cacau')
    expect(res.texto).toContain('*Total — Meta MeC R$ 22.500,00*')
  })

  it('MENSAGEM PRÉ-MÊS loja só-Cacau: exibe apenas Meta Cacau na tabela e no resumo', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 02',
      lojaNome: 'Cacau Show Centro I',
      mesNome: 'Novembro',
      mesNum: 11,
      ano: 2026,
      distribuicaoDiaria: [
        {
          dia_mes: 1,
          meta_cacau_dia: 10000,
          realizado_faturamento_dia: 0,
        },
      ],
    })

    expect(res.metaMec).toBe(0)
    expect(res.metaCacau).toBe(10000)
    expect(res.realizado).toBe(0)

    expect(res.texto).toContain('• *Total da Meta Cacau:* R$')
    expect(res.texto).not.toContain('Total da Meta MeC')
    expect(res.texto).not.toContain('Realizado')
    expect(res.texto).not.toContain('Atingimento')

    // Tabela diária só Cacau
    expect(res.texto).toContain('*01/11 — Meta Cacau R$ 10.000,00*')
    expect(res.texto).not.toContain('Meta MeC')
    expect(res.texto).toContain('*Total — Meta Cacau R$ 10.000,00*')
  })

  it('CRITÉRIO DE ACEITAÇÃO 4: com realizado maior que zero (meio do mês), Realizado e Atingimentos individuais voltam a aparecer', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      mesNum: 11,
      ano: 2026,
      distribuicaoDiaria: [
        {
          dia_mes: 1,
          meta_mec_dia: 12500,
          meta_cacau_dia: 10000,
          realizado_faturamento_dia: 13100,
        },
        {
          dia_mes: 2,
          meta_mec_dia: 10000,
          meta_cacau_dia: 8000,
          realizado_faturamento_dia: 9500,
        },
      ],
    })

    expect(res.metaMec).toBe(22500)
    expect(res.metaCacau).toBe(18000)
    expect(res.realizado).toBe(22600)
    expect(res.atingimentoMecPct).toBeCloseTo((22600 / 22500) * 100, 2)
    expect(res.atingimentoCacauPct).toBeCloseTo((22600 / 18000) * 100, 2)

    // Resumo no meio do mês deve conter Realizado e Atingimentos
    expect(res.texto).toContain('• *Total da Meta MeC:* R$')
    expect(res.texto).toContain('• *Total da Meta Cacau:* R$')
    expect(res.texto).toContain('• *Realizado:* R$ 22.600,00')
    expect(res.texto).toContain('• *Atingimento Meta MeC:* 100.4%')
    expect(res.texto).toContain('• *Atingimento Meta Cacau:* 125.6%')

    // Tabela diária continua mostrando apenas as metas
    expect(res.texto).toContain('*01/11 — Meta MeC R$ 12.500,00 — Meta Cacau R$ 10.000,00*')
    expect(res.texto).toContain('*Total — Meta MeC R$ 22.500,00 — Meta Cacau R$ 18.000,00*')
    expect(res.texto).not.toContain('Real R$')
  })

  it('usa fallback de metaMensal quando distribuição diária estiver vazia em pré-mês', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Novembro',
      mesNum: 11,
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

    expect(res.texto).toContain('• *Total da Meta MeC:* R$ 420.000,00')
    // Como realizado é 0, não exibe Realizado nem Atingimento
    expect(res.texto).not.toContain('Realizado:')
    expect(res.texto).not.toContain('Atingimento Meta MeC:')

    // Tabela diária com dias zerados no formato limpo
    expect(res.texto).toContain('*01/11 — Meta MeC R$ 0,00*')
    // Total da tabela usa fallback
    expect(res.texto).toContain('*Total — Meta MeC R$ 420.000,00*')
  })

  it('mantém total da tabela com R$ 0,00 quando meta e realizado forem zero em loja não configurada', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 04',
      lojaNome: 'Havaianas Taubaté',
      mesNome: 'Janeiro',
      mesNum: 1,
      ano: 2026,
      distribuicaoDiaria: [],
      metaMensal: null,
    })

    expect(res.metaMec).toBe(0)
    expect(res.metaCacau).toBe(0)
    expect(res.realizado).toBe(0)

    expect(res.texto).toContain('*01/01 — Meta R$ 0,00*')
    expect(res.texto).toContain('*Total — Meta R$ 0,00*')
    expect(res.texto).not.toContain('Realizado')
  })
})
