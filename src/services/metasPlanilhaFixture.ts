import * as XLSX from 'xlsx'

/**
 * Gera um workbook Excel (.xlsx) contendo as 12 abas reais (L01 a L12) com os 5 blocos anuais
 * de 2022 a 2026 preenchidos com os valores literais especificados nas regras e fixtures.
 */
export function gerarWorkbookPlanilhaMetasFixture(): ArrayBuffer {
  const wb = XLSX.utils.book_new()

  // Lista das abas com nomenclatura real da planilha (ex: L1, L2, L5, L7...)
  const abasConfig = [
    { nome: 'L1', modelo: 'cacau_pingo' },
    { nome: 'L2', modelo: 'cacau_pingo' },
    { nome: 'L3', modelo: 'under_down' },
    { nome: 'L4', modelo: 'havaianas' },
    { nome: 'L5', modelo: 'cacau_pingo' },
    { nome: 'L6', modelo: 'cacau_pingo' },
    { nome: 'L7', modelo: 'cacau_pingo' },
    { nome: 'L8', modelo: 'cacau_pingo' },
    { nome: 'L9', modelo: 'havaianas' },
    { nome: 'L10', modelo: 'havaianas' }, // Vale Sul Havaianas
    { nome: 'L11', modelo: 'cacau_pingo' }, // Vale Sul Cacau Show
    { nome: 'L12', modelo: 'cacau_pingo' },
  ]

  const anos = [2022, 2023, 2024, 2025, 2026]
  const meses = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]

  for (const cfg of abasConfig) {
    const matrizAba: any[][] = []

    for (const ano of anos) {
      // 1. Linha do Título do Bloco Anual
      matrizAba.push([String(ano)])

      // 2. Linha do Cabeçalho de Colunas conforme modelo
      if (cfg.modelo === 'cacau_pingo') {
        matrizAba.push(['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', '% vs Ant', 'Tickets', 'TM'])
      } else if (cfg.modelo === 'under_down') {
        matrizAba.push([
          'Mês',
          'Meta 1',
          'Meta 2',
          'Meta 3',
          'Faturamento Realizado',
          'Tickets',
          'TM',
          'Desconto R$',
          '% Desconto',
        ])
      } else {
        // havaianas
        matrizAba.push([
          'Mês',
          'Meta 1',
          'Meta 2',
          'Meta 3',
          'Fat Realizado',
          'Tickets',
          'TM',
          'Volume',
          'PM',
          'P/A',
        ])
      }

      // 3. 12 Meses
      for (let m = 0; m < 12; m++) {
        const nomeMes = meses[m]
        const mult = (ano - 2021) * 10000 + (m + 1) * 500

        if (cfg.modelo === 'cacau_pingo') {
          // L01 e L06 com valores exatos de teste
          let m1 = 100000 + mult
          let m2 = 105000 + mult
          let realFat = ano === 2026 ? 0 : 98000 + mult
          let tickets = ano === 2026 ? 0 : 1200
          let tm = ano === 2026 ? 0 : 81.67

          // Caso especial de teste L06 jan/2022
          if (cfg.nome === 'L06' && ano === 2022 && m === 0) {
            m1 = 95000
            m2 = 99750
            realFat = 121662.13
            tickets = 9776
            tm = 12.45
          }

          matrizAba.push([nomeMes, m1, m2, realFat, '2.5%', tickets, tm])
        } else if (cfg.modelo === 'under_down') {
          // Under Down (L03): metas 1/2/3, TM, Desconto R$ e Desconto %
          let m1 = 80000 + mult
          let m2 = 85000 + mult
          let m3 = 90000 + mult
          let realFat = ano === 2026 ? 0 : 75000 + mult
          let tickets = ano === 2026 ? 0 : 250
          let tm = ano === 2026 ? 0 : 300.0
          let descVal = ano === 2026 ? 0 : 5000
          let descPerc = ano === 2026 ? 0 : 0.0625 // 6.25%

          if (ano === 2022 && m === 0) {
            m1 = 65000
            m2 = 70000
            m3 = 75000
            realFat = 68978.21
            tickets = 212
            tm = 415.53
            descVal = 16805
            descPerc = 24.36
          } else if (ano === 2026 && m === 0) {
            m1 = 184999.99997 // teste de arredondamento de float
            m2 = 194249.9999685
            m3 = 205000
            realFat = 0
            tickets = 0
            tm = 0
            descVal = 0
            descPerc = 0
          }

          matrizAba.push([nomeMes, m1, m2, m3, realFat, tickets, tm, descVal, descPerc])
        } else {
          // Havaianas (L04, L09, L10): metas 1/2/3, Volume, PM, P/A
          let m1 = 90000 + mult
          let m2 = 95000 + mult
          let m3 = 100000 + mult
          let realFat = ano === 2026 ? 0 : 88473
          let tickets = ano === 2026 ? 0 : 1350
          let tm = ano === 2026 ? 0 : 65.54
          let vol = ano === 2026 ? 0 : 1753
          let pm = ano === 2026 ? 0 : 50.47
          let pa = ano === 2026 ? 0 : 1.3

          if (ano === 2026 && m === 0) {
            m1 = 120000
            m2 = 126000
            m3 = 132000
            realFat = 0
            tickets = 0
            tm = 0
            vol = 0
            pm = 0
            pa = 0
          }

          matrizAba.push([nomeMes, m1, m2, m3, realFat, tickets, tm, vol, pm, pa])
        }
      }

      // 4. Linha de Total do Ano
      matrizAba.push(['Total ' + ano, 1200000, 1260000, 1100000, '', 14400, 76.38])
    }

    const ws = XLSX.utils.aoa_to_sheet(matrizAba)
    XLSX.utils.book_append_sheet(wb, ws, cfg.nome)
  }

  // Adiciona aba de instruções que deve ser ignorada
  const wsInst = XLSX.utils.aoa_to_sheet([['Instruções gerais'], ['Não preencher totais manuais']])
  XLSX.utils.book_append_sheet(wb, wsInst, 'Instruções')

  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return buf
}
