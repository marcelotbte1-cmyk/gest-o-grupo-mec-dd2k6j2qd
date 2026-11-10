import { describe, it, expect } from 'vitest'
import { PESOS_DIAS_SEMANA_DEFAULT_UNIFORME, CHAVE_CONFIG_PESOS_DIAS_SEMANA } from './metas'
import { DESCRICOES_CAIXINHA_PADRAO } from './caixinhaFornecedores'

describe('Melhorias Grupo MeC', () => {
  it('(3) deve conter exatamente os 36 itens especificados nas pré-descrições de caixinha', () => {
    const listaEsperada = [
      'Água não vendável',
      'Água vendável',
      'Alimentação Funcionário',
      'Aquamix',
      'Bonificação Eventual',
      'Brindes',
      'Cartório',
      'Combustível',
      'Compras São Paulo',
      'Coquetel',
      'Correio',
      'Costureira',
      'Devolução Clientes',
      'Dobra Funcionários',
      'Entrada',
      'Moedas',
      'Estacionamento',
      'Exame Médico Funcionários',
      'Frutas Fondue',
      'Gráfica',
      'Lavanderia',
      'Manutenção Loja',
      'Material de Escritório',
      'Material de Informática',
      'Material de Limpeza',
      'Material Descartável',
      'Transporte',
      'MKT',
      'Pagamento de Fixo',
      'Pagamento de Temporário',
      'Pedágio',
      'Produtos Cafeteria',
      'Uber/99 entregas',
      'Uniformes',
      'Vale Transporte',
      'Viagem SP',
      'VR Domingo / Feriado',
    ]

    expect(DESCRICOES_CAIXINHA_PADRAO).toHaveLength(36)
    expect(DESCRICOES_CAIXINHA_PADRAO).toEqual(listaEsperada)
  })

  it('(4) deve possuir pesos padrão uniforme (1 para cada dia) e chave de configuração por loja', () => {
    expect(CHAVE_CONFIG_PESOS_DIAS_SEMANA).toBe('pesos_dias_semana')
    for (let d = 0; d <= 6; d++) {
      expect(PESOS_DIAS_SEMANA_DEFAULT_UNIFORME[d]).toBe(1)
    }
  })

  it('(4) simula rateio com pesos diferenciados seg-sex vs sabado vs domingo', () => {
    const pesosPersonalizados: Record<number, number> = {
      0: 0, // Domingo fechado (peso 0)
      1: 1, // Seg
      2: 1, // Ter
      3: 1, // Qua
      4: 1, // Qui
      5: 1, // Sex
      6: 1.5, // Sáb (pico)
    }

    // Supondo 1 semana operante (dias 1 a 6 abertos, dia 0 fechado)
    const somaPesos = Object.values(pesosPersonalizados).reduce((acc, p) => acc + p, 0)
    expect(somaPesos).toBe(6.5)

    const metaSemanal = 65000
    const metaSabado = (metaSemanal * pesosPersonalizados[6]) / somaPesos
    const metaSegunda = (metaSemanal * pesosPersonalizados[1]) / somaPesos

    expect(metaSabado).toBe(15000)
    expect(metaSegunda).toBe(10000)
  })
})
