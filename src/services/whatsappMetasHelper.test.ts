import { describe, it, expect } from 'vitest'
import {
  normalizarNumeroWhatsApp,
  extrairNumerosWhatsApp,
  validarCampoWhatsAppCadastros,
  formatarMensagemWhatsAppMetas,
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

  it('extrai meta de referência diária respeitando os perfis de loja', () => {
    // Cacau Show com MeC
    expect(
      extrairMetaDiaRef({ meta_mec_dia: 10000, meta_cacau_dia: 8000 }, 'L01', 'Cacau Show'),
    ).toBe(10000)
    // Cacau Show com apenas Cacau
    expect(
      extrairMetaDiaRef({ meta_mec_dia: 0, meta_cacau_dia: 8000 }, 'L02', 'Cacau Show Centro'),
    ).toBe(8000)
    // Pingo Doce
    expect(extrairMetaDiaRef({ meta_1_dia: 5000, meta_2_dia: 6000 }, 'L06', 'Pingo Doce')).toBe(
      5000,
    )
    // Havaianas
    expect(extrairMetaDiaRef({ meta_pe_dia: 3000, meta_1_dia: 4000 }, 'L04', 'Havaianas')).toBe(
      4000,
    )
  })

  it('formata mensagem de loja só-MeC (ex: L01) com resumo sem Meta Total e COM TABELA DIÁRIA COMPLETA', () => {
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
          realizado_faturamento_dia: 13100,
        },
        {
          dia_mes: 2,
          meta_mec_dia: 10000,
          realizado_faturamento_dia: 9500,
        },
        // Dias restantes não cadastrados (devem sair com meta 0 e % '—')
      ],
    })

    expect(res.metaMec).toBe(22500)
    expect(res.metaCacau).toBe(0)
    expect(res.realizado).toBe(22600)
    expect(res.atingimentoMecPct).toBeCloseTo((22600 / 22500) * 100, 2)
    expect(res.atingimentoCacauPct).toBeNull()

    // Cabeçalho e resumo
    expect(res.texto).toContain('*Resumo de Metas — Loja 01 (Cacau Show Taubaté Shopping)*')
    expect(res.texto).toContain('Competência: Novembro/2026')
    expect(res.texto).toContain('• *Total da Meta MeC:* R$')
    expect(res.texto).toContain('• *Realizado:* R$')
    expect(res.texto).toContain('• *Atingimento Meta MeC:* 100.4%')

    // NÃO DEVE CONTER Meta Total nem o bloco Cacau
    expect(res.texto).not.toContain('Meta Total')
    expect(res.texto).not.toContain('• *Total da Meta Cacau:*')
    expect(res.texto).not.toContain('Atingimento Meta Cacau')

    // NÃO deve conter a frase solta antiga sem tabela
    expect(res.texto).not.toContain('Acompanhado da tabela da distribuição diária')

    // TABELA DIÁRIA:
    expect(res.texto).toContain('*Distribuição Diária:*')
    // Dia 1: 13100 / 12500 = 104.8%
    expect(res.texto).toContain('*01/11 — Meta R$ 12.500,00 — Real R$ 13.100,00 — 104.8%*')
    // Dia 2: 9500 / 10000 = 95.0%
    expect(res.texto).toContain('*02/11 — Meta R$ 10.000,00 — Real R$ 9.500,00 — 95.0%*')
    // Dia 30 (novembro tem 30 dias): dia zerado mostra '—' no lugar da %
    expect(res.texto).toContain('*30/11 — Meta R$ 0,00 — Real R$ 0,00 — —*')

    // Linha de total ao fim da tabela: '*Total — Meta R$ X — Real R$ Y — Z%*'
    // 22600 / 22500 = 100.4%
    expect(res.texto).toContain('*Total — Meta R$ 22.500,00 — Real R$ 22.600,00 — 100.4%*')

    // Rodapé
    expect(res.texto).toContain('_Acompanhamento gerado pelo Gestão Grupo MeC_')

    // Deve conter todas as 30 linhas de dias de novembro
    for (let d = 1; d <= 30; d++) {
      const diaFmt = `${String(d).padStart(2, '0')}/11`
      expect(res.texto).toContain(`*${diaFmt} — Meta `)
    }
  })

  it('formata mensagem de loja só-Cacau com apenas bloco Cacau e tabela diária', () => {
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
          realizado_faturamento_dia: 12000,
        },
      ],
    })

    expect(res.metaMec).toBe(0)
    expect(res.metaCacau).toBe(10000)
    expect(res.realizado).toBe(12000)
    expect(res.atingimentoCacauPct).toBe(120)
    expect(res.atingimentoMecPct).toBeNull()

    expect(res.texto).toContain('• *Total da Meta Cacau:* R$')
    expect(res.texto).toContain('• *Realizado:* R$')
    expect(res.texto).toContain('• *Atingimento Meta Cacau:* 120.0%')
    expect(res.texto).not.toContain('Meta Total')
    expect(res.texto).not.toContain('Total da Meta MeC')

    // Tabela diária
    expect(res.texto).toContain('*01/11 — Meta R$ 10.000,00 — Real R$ 12.000,00 — 120.0%*')
    expect(res.texto).toContain('*Total — Meta R$ 10.000,00 — Real R$ 12.000,00 — 120.0%*')
  })

  it('trata dia com meta zerada exibindo "—" no lugar da % sem quebrar', () => {
    const res = formatarMensagemWhatsAppMetas({
      lojaCodigo: 'Loja 01',
      lojaNome: 'Cacau Show Taubaté Shopping',
      mesNome: 'Fevereiro',
      mesNum: 2,
      ano: 2026,
      distribuicaoDiaria: [
        {
          dia_mes: 1,
          meta_mec_dia: 0,
          realizado_faturamento_dia: 500,
        },
        {
          dia_mes: 2,
          meta_mec_dia: 2000,
          realizado_faturamento_dia: 0,
        },
      ],
    })

    // Dia 1: meta 0, real 500 -> % é '—'
    expect(res.texto).toContain('*01/02 — Meta R$ 0,00 — Real R$ 500,00 — —*')
    // Dia 2: meta 2000, real 0 -> % é 0.0%
    expect(res.texto).toContain('*02/02 — Meta R$ 2.000,00 — Real R$ 0,00 — 0.0%*')
    // Fevereiro/2026 tem 28 dias
    expect(res.texto).toContain('*28/02 — Meta R$ 0,00 — Real R$ 0,00 — —*')
    expect(res.texto).not.toContain('*29/02 —')
  })

  it('usa fallback de metaMensal quando distribuição diária estiver vazia', () => {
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
    expect(res.atingimentoMecPct).toBe(0)

    expect(res.texto).toContain('• *Total da Meta MeC:* R$')
    expect(res.texto).toContain('• *Realizado:* R$ 0,00')
    expect(res.texto).toContain('• *Atingimento Meta MeC:* 0.0%')

    // Tabela diária com dias zerados sem quebrar
    expect(res.texto).toContain('*01/11 — Meta R$ 0,00 — Real R$ 0,00 — —*')
    // Total da tabela usa fallback metaTotalRef (420000)
    expect(res.texto).toContain('*Total — Meta R$ 420.000,00 — Real R$ 0,00 — 0.0%*')
  })

  it('mantém total da tabela com "—" quando meta e realizado forem zero', () => {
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

    expect(res.texto).toContain('*Total — Meta R$ 0,00 — Real R$ 0,00 — —*')
  })
})
