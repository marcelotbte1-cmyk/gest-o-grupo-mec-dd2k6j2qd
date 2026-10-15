import { describe, it, expect } from 'vitest'
import { normalizarTextoComparacao, identificarLojaArquivo } from './lojaIdentificacaoService'
import type { Loja } from '@/types'

const mockLojas: Loja[] = [
  {
    id: 'loja1',
    codigo: 'Loja 01',
    nome: 'Cacau Show Taubaté Shopping',
    empresa_id: 'emp1',
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Shopping',
    apelidos: [
      'SP TAUBATE SHOPPING',
      'TAUBATE SHOPPING',
      'CACAU SHOW TAUBATE SHOPPING',
      'L01',
      'L1',
    ],
    created: '',
    updated: '',
  },
  {
    id: 'loja2',
    codigo: 'Loja 02',
    nome: 'Cacau Show Centro I',
    empresa_id: 'emp1',
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Rua',
    apelidos: [
      'SP TAUBATE CENTRO',
      'TAUBATE CENTRO I',
      'CACAU SHOW CENTRO I',
      'CENTRO I',
      'L02',
      'L2',
    ],
    created: '',
    updated: '',
  },
  {
    id: 'loja7',
    codigo: 'Loja 07',
    nome: 'Cacau Show Taubaté Centro II',
    empresa_id: 'emp1',
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Rua',
    apelidos: [
      'SP TAUBATE CENTRO II',
      'TAUBATE CENTRO II',
      'CACAU SHOW TAUBATE CENTRO II',
      'CENTRO II',
      'L07',
      'L7',
    ],
    created: '',
    updated: '',
  },
  {
    id: 'loja8',
    codigo: 'Loja 08',
    nome: 'Cacau Show Santa Teresinha',
    empresa_id: 'emp1',
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Rua',
    apelidos: ['CACAU SHOW SANTA TERESINHA', 'SANTA TERESINHA', 'L08', 'L8'],
    created: '',
    updated: '',
  },
  {
    id: 'loja5',
    codigo: 'Loja 05',
    nome: 'Cacau Show Shopping Patio Pinda',
    empresa_id: 'emp1',
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Shopping',
    apelidos: [
      'SP PINDAMONHANGABA SH PATIO PINDA',
      'Pindamonhangaba Shopping Patio Pinda',
      'Patio Pinda',
      'CACAU SHOW SHOPPING PATIO PINDA',
      'PATIO PINDA CACAU',
      'SHOPPING PATIO PINDA',
      'PINDA SHOPPING',
      'L05',
      'L5',
    ],
    created: '',
    updated: '',
  },
]

describe('Serviço de Identificação de Loja por Apelidos e Rótulo do PDV', () => {
  it('normaliza texto removendo acentos e pontuação', () => {
    expect(normalizarTextoComparacao('SP TAUBATÉ CENTRO')).toBe('sp taubate centro')
    expect(normalizarTextoComparacao('  Cacau   Show   Centro I  ')).toBe('cacau show centro i')
  })

  it('(DECISÃO DO USUÁRIO) Rótulo "SP TAUBATE CENTRO" identifica unicamente a Loja 02 sem conflito com Loja 07', () => {
    const loja02 = mockLojas.find((l) => l.codigo === 'Loja 02')!
    const res = identificarLojaArquivo('SP TAUBATE CENTRO', loja02, mockLojas)

    expect(res.status).toBe('correspondencia_unica')
    expect(res.lojaIdentificada?.codigo).toBe('Loja 02')
    expect(res.ehLojaAtual).toBe(true)
    expect(res.bloquearImportacao).toBe(false)
    expect(res.precisaConfirmacao).toBe(false)
  })

  it('Rótulo "SP TAUBATE CENTRO II" identifica unicamente a Loja 07', () => {
    const loja07 = mockLojas.find((l) => l.codigo === 'Loja 07')!
    const res = identificarLojaArquivo('SP TAUBATE CENTRO II', loja07, mockLojas)

    expect(res.status).toBe('correspondencia_unica')
    expect(res.lojaIdentificada?.codigo).toBe('Loja 07')
    expect(res.ehLojaAtual).toBe(true)
    expect(res.bloquearImportacao).toBe(false)
    expect(res.precisaConfirmacao).toBe(false)
  })

  it('Bloqueia importação se o arquivo pertencer a outra loja conhecida (ex: arquivo L01 com L02 selecionada)', () => {
    const loja02 = mockLojas.find((l) => l.codigo === 'Loja 02')!
    const res = identificarLojaArquivo('SP TAUBATE SHOPPING', loja02, mockLojas)

    expect(res.status).toBe('correspondencia_unica')
    expect(res.lojaIdentificada?.codigo).toBe('Loja 01')
    expect(res.ehLojaAtual).toBe(false)
    expect(res.bloquearImportacao).toBe(true)
    expect(res.precisaConfirmacao).toBe(false)
    expect(res.mensagem).toContain('O arquivo pertence à Loja 01')
    expect(res.mensagem).toContain('Por segurança, a importação foi bloqueada.')
  })

  it('Bloqueia importação se arquivo for da Loja 07 mas Loja 02 estiver selecionada', () => {
    const loja02 = mockLojas.find((l) => l.codigo === 'Loja 02')!
    const res = identificarLojaArquivo('SP TAUBATE CENTRO II', loja02, mockLojas)

    expect(res.status).toBe('correspondencia_unica')
    expect(res.lojaIdentificada?.codigo).toBe('Loja 07')
    expect(res.ehLojaAtual).toBe(false)
    expect(res.bloquearImportacao).toBe(true)
  })

  it('(ITEM 1) Rótulo "SP PINDAMONHANGABA SH PATIO PINDA" identifica unicamente a Loja 05 sem pedir confirmação', () => {
    const loja05 = mockLojas.find((l) => l.codigo === 'Loja 05')!
    const res = identificarLojaArquivo('SP PINDAMONHANGABA SH PATIO PINDA', loja05, mockLojas)

    expect(res.status).toBe('correspondencia_unica')
    expect(res.lojaIdentificada?.codigo).toBe('Loja 05')
    expect(res.ehLojaAtual).toBe(true)
    expect(res.bloquearImportacao).toBe(false)
    expect(res.precisaConfirmacao).toBe(false)
  })

  it('(ITEM 1) Variações "Pindamonhangaba Shopping Patio Pinda" e "Patio Pinda" identificam unicamente a Loja 05', () => {
    const loja05 = mockLojas.find((l) => l.codigo === 'Loja 05')!
    const res1 = identificarLojaArquivo('Pindamonhangaba Shopping Patio Pinda', loja05, mockLojas)
    expect(res1.status).toBe('correspondencia_unica')
    expect(res1.lojaIdentificada?.codigo).toBe('Loja 05')
    expect(res1.precisaConfirmacao).toBe(false)

    const res2 = identificarLojaArquivo('Patio Pinda', loja05, mockLojas)
    expect(res2.status).toBe('correspondencia_unica')
    expect(res2.lojaIdentificada?.codigo).toBe('Loja 05')
    expect(res2.precisaConfirmacao).toBe(false)
  })

  it('Solicita confirmação/escolha se o rótulo for ambíguo ou desconhecido (não bloqueia sumariamente)', () => {
    const loja02 = mockLojas.find((l) => l.codigo === 'Loja 02')!
    const res = identificarLojaArquivo('ROTA EXTERNA NOVA', loja02, mockLojas)

    expect(res.status).toBe('nao_identificada')
    expect(res.bloquearImportacao).toBe(false)
    expect(res.precisaConfirmacao).toBe(true)
    expect(res.mensagem).toContain('não corresponde com certeza')
  })
})
