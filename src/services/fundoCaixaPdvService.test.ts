import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  normalizarCodigoPdv,
  calcularPlanejamentoRateioFundo,
  aplicarAtualizacaoFundoPdvs,
} from './fundoCaixaPdvService'
import type { PDV, Loja } from '@/types'
import pb from '@/lib/pocketbase/client'

describe('fundoCaixaPdvService - Atualização do Fundo Fixo dos PDVs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('normalizarCodigoPdv', () => {
    it('deve extrair dígitos de códigos como "PDV 01", "PDV02", "Caixa 1"', () => {
      expect(normalizarCodigoPdv('PDV 01')).toBe('1')
      expect(normalizarCodigoPdv('PDV02')).toBe('2')
      expect(normalizarCodigoPdv('Caixa 1')).toBe('1')
      expect(normalizarCodigoPdv('01')).toBe('1')
      expect(normalizarCodigoPdv('1')).toBe('1')
    })

    it('deve normalizar texto alfanumérico caso não haja dígitos', () => {
      expect(normalizarCodigoPdv('Balcao')).toBe('balcao')
      expect(normalizarCodigoPdv('')).toBe('')
    })
  })

  describe('calcularPlanejamentoRateioFundo', () => {
    it('deve identificar que não precisa de atualização se o valor do relatório for igual ao fundo cadastrado', () => {
      const pdvs: PDV[] = [
        {
          id: 'pdv_1',
          loja_id: 'lj_2',
          codigo: 'PDV 01',
          fundo_fixo: 200,
          ativo: true,
        },
        {
          id: 'pdv_2',
          loja_id: 'lj_2',
          codigo: 'PDV 02',
          fundo_fixo: 200,
          ativo: true,
        },
      ]
      const plan = calcularPlanejamentoRateioFundo(400, pdvs)
      expect(plan.necessitaAtualizacao).toBe(false)
      expect(plan.valorAnteriorTotal).toBe(400)
      expect(plan.valorNovoTotal).toBe(400)
      expect(plan.diferenca).toBe(0)
    })

    it('deve distribuir igualmente entre múltiplos PDVs quando o relatório trouxer o total consolidado', () => {
      // Exemplo: Loja 2 com 2 PDVs cujo fundo total no cadastro é R$ 400 (200 + 200),
      // mas o relatório traz R$ 600
      const pdvs: PDV[] = [
        {
          id: 'pdv_1',
          loja_id: 'lj_2',
          codigo: 'PDV 01',
          fundo_fixo: 200,
          ativo: true,
        },
        {
          id: 'pdv_2',
          loja_id: 'lj_2',
          codigo: 'PDV 02',
          fundo_fixo: 200,
          ativo: true,
        },
      ]
      const plan = calcularPlanejamentoRateioFundo(600, pdvs)
      expect(plan.necessitaAtualizacao).toBe(true)
      expect(plan.tipoRateio).toBe('distribuicao_igual')
      expect(plan.valorAnteriorTotal).toBe(400)
      expect(plan.valorNovoTotal).toBe(600)
      expect(plan.diferenca).toBe(200)

      expect(plan.detalhePorPdv).toHaveLength(2)
      expect(plan.detalhePorPdv[0].valorNovo).toBe(300)
      expect(plan.detalhePorPdv[0].alterado).toBe(true)
      expect(plan.detalhePorPdv[1].valorNovo).toBe(300)
      expect(plan.detalhePorPdv[1].alterado).toBe(true)
      expect(plan.mensagemAviso).toContain('distribuído igualmente')
    })

    it('deve ajustar centavos ímpares no primeiro PDV ao distribuir igualmente', () => {
      // R$ 500 para 3 PDVs: 166.66 + 166.66 + 166.66 = 499.98 -> 1º PDV fica com 166.68
      const pdvs: PDV[] = [
        {
          id: 'pdv_1',
          loja_id: 'lj_1',
          codigo: 'PDV 01',
          fundo_fixo: 100,
          ativo: true,
        },
        {
          id: 'pdv_2',
          loja_id: 'lj_1',
          codigo: 'PDV 02',
          fundo_fixo: 100,
          ativo: true,
        },
        {
          id: 'pdv_3',
          loja_id: 'lj_1',
          codigo: 'PDV 03',
          fundo_fixo: 100,
          ativo: true,
        },
      ]
      const plan = calcularPlanejamentoRateioFundo(500, pdvs)
      expect(plan.necessitaAtualizacao).toBe(true)
      expect(plan.detalhePorPdv[0].valorNovo).toBe(166.68)
      expect(plan.detalhePorPdv[1].valorNovo).toBe(166.66)
      expect(plan.detalhePorPdv[2].valorNovo).toBe(166.66)
      const soma =
        plan.detalhePorPdv[0].valorNovo +
        plan.detalhePorPdv[1].valorNovo +
        plan.detalhePorPdv[2].valorNovo
      expect(Math.round(soma * 100) / 100).toBe(500)
    })

    it('deve atribuir diretamente quando a loja possuir apenas 1 PDV', () => {
      const pdvs: PDV[] = [
        {
          id: 'pdv_unico',
          loja_id: 'lj_3',
          codigo: 'PDV 01',
          fundo_fixo: 250,
          ativo: true,
        },
      ]
      const plan = calcularPlanejamentoRateioFundo(350, pdvs)
      expect(plan.necessitaAtualizacao).toBe(true)
      expect(plan.tipoRateio).toBe('direto_unico')
      expect(plan.detalhePorPdv[0].valorAnterior).toBe(250)
      expect(plan.detalhePorPdv[0].valorNovo).toBe(350)
      expect(plan.detalhePorPdv[0].alterado).toBe(true)
    })

    it('deve usar o detalhamento por PDV quando fornecido pelo relatório', () => {
      const pdvs: PDV[] = [
        {
          id: 'pdv_1',
          loja_id: 'lj_2',
          codigo: 'PDV 01',
          fundo_fixo: 200,
          ativo: true,
        },
        {
          id: 'pdv_2',
          loja_id: 'lj_2',
          codigo: 'PDV 02',
          fundo_fixo: 200,
          ativo: true,
        },
      ]
      const fundosRelatorio = [
        { pdv: '1', valor: 300 },
        { pdv: '2', valor: 250 },
      ]

      const plan = calcularPlanejamentoRateioFundo(550, pdvs, fundosRelatorio)
      expect(plan.necessitaAtualizacao).toBe(true)
      expect(plan.tipoRateio).toBe('detalhado_relatorio')
      expect(plan.detalhePorPdv.find((d) => d.pdvId === 'pdv_1')?.valorNovo).toBe(300)
      expect(plan.detalhePorPdv.find((d) => d.pdvId === 'pdv_2')?.valorNovo).toBe(250)
    })

    it('deve lidar com caso onde a loja não tem PDVs cadastrados', () => {
      const plan = calcularPlanejamentoRateioFundo(400, [])
      expect(plan.necessitaAtualizacao).toBe(false)
      expect(plan.tipoRateio).toBe('sem_pdvs')
      expect(plan.detalhePorPdv).toHaveLength(0)
    })
  })

  describe('aplicarAtualizacaoFundoPdvs (Persistência e Trilha de Auditoria)', () => {
    const lojaMock: Loja = {
      id: 'lj_2',
      empresa_id: 'emp_1',
      codigo: 'L02',
      nome: 'Taubaté Centro I',
      segmento: 'Franquia Cacau Show',
      local_tipo: 'Loja de Rua',
      created: '2026-01-01',
      updated: '2026-01-01',
    }

    it('deve atualizar os PDVs alterados e gravar na tabela de auditoria com valor_anterior e valor_novo', async () => {
      const updatePdvMock = vi.fn().mockResolvedValue({ id: 'pdv_1', fundo_fixo: 300 })
      const createAuditoriaMock = vi.fn().mockResolvedValue({ id: 'aud_1' })

      vi.spyOn(pb, 'collection').mockImplementation((collName: string) => {
        if (collName === 'pdvs') {
          return { update: updatePdvMock } as any
        }
        if (collName === 'auditoria') {
          return { create: createAuditoriaMock } as any
        }
        return {} as any
      })

      // Simula usuário logado
      Object.defineProperty(pb, 'authStore', {
        value: { model: { id: 'usr_test_123' } },
        writable: true,
      })

      const planejamento = {
        necessitaAtualizacao: true,
        valorAnteriorTotal: 200,
        valorNovoTotal: 300,
        diferenca: 100,
        tipoRateio: 'direto_unico' as const,
        mensagemAviso: 'Atualização direta',
        detalhePorPdv: [
          {
            pdvId: 'pdv_1',
            codigo: 'PDV 01',
            valorAnterior: 200,
            valorNovo: 300,
            alterado: true,
            motivoRateio: 'Atualização direta no único PDV',
          },
        ],
      }

      const res = await aplicarAtualizacaoFundoPdvs(planejamento, lojaMock, '2026-09-17')

      expect(res.sucesso).toBe(true)
      expect(res.totalAtualizado).toBe(1)
      expect(res.auditoriasCriadas).toBe(1)
      expect(updatePdvMock).toHaveBeenCalledWith('pdv_1', { fundo_fixo: 300 })
      expect(createAuditoriaMock).toHaveBeenCalledWith(
        expect.objectContaining({
          entidade: 'pdvs',
          registro_id: 'pdv_1',
          campo: 'fundo_fixo',
          valor_anterior: 'R$ 200,00',
          valor_novo: 'R$ 300,00',
          usuario_id: 'usr_test_123',
        }),
      )
      expect(createAuditoriaMock.mock.calls[0][0].justificativa).toContain(
        'importação do relatório',
      )
      expect(createAuditoriaMock.mock.calls[0][0].justificativa).toContain('L02 - Taubaté Centro I')
    })
  })
})
