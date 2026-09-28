import * as XLSX from 'xlsx'

/**
 * Gera um workbook Excel (.xlsx) contendo as 12 abas reais (L1 a L12)
 * no formato real contínuo com ['Mês', 'Ano', ...] de 2022 a 2026 preenchidas
 * com os valores literais extraídos da fixture real 12.METAS.
 */
export function gerarWorkbookPlanilhaMetasFixture(): ArrayBuffer {
  const wb = XLSX.utils.book_new()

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
    { nome: 'L11', modelo: 'cacau_pingo' }, // Vale Sul / Pingo Doce
    { nome: 'L12', modelo: 'cacau_pingo' },
  ]

  const mesesAbrev = [
    'Jan',
    'Fev',
    'Mar',
    'Abr',
    'Mai',
    'Jun',
    'Jul',
    'Ago',
    'Set',
    'Out',
    'Nov',
    'Dez',
  ]
  const anos = [2022, 2023, 2024, 2025, 2026]

  for (const cfg of abasConfig) {
    const matrizAba: any[][] = []

    // 1. Cabeçalho de colunas conforme modelo
    if (cfg.modelo === 'cacau_pingo') {
      matrizAba.push([
        'Mês',
        'Ano',
        'M1',
        'M2',
        'Fat Liq',
        '%ano',
        'Qtde de Ticket',
        '% Qtde Ticket',
        'TM',
        '% TM',
      ])
    } else if (cfg.modelo === 'under_down') {
      matrizAba.push([
        'Mês',
        'Ano',
        'M1',
        'M2',
        'M3',
        'Faturamento Liquido',
        '%AA/AT',
        'Tíquetes',
        '%26/25',
        'TM',
        '%26/25',
        'Desc',
        '% Desc',
      ])
    } else {
      matrizAba.push([
        'Mês',
        'Ano',
        'M1',
        'M2',
        'M3',
        'Fat Liq',
        '2025/2024%',
        'Volume com pin',
        '2025/2024%',
        'Qtde Tickets',
        '2025/2024%',
        'PM',
        '2025/2024%',
        'Ticket médio',
        '2025/2024%',
        'P/A',
        '2025/2024%',
      ])
    }

    // 2. Linhas de dados (5 anos x 12 meses = 60 competências de 2022 a 2026)
    for (const ano of anos) {
      const yy = ano % 100 // 22, 23, 24, 25, 26
      for (let m = 0; m < 12; m++) {
        const nomeMes = mesesAbrev[m]
        const mult = (ano - 2021) * 10000 + (m + 1) * 500

        if (cfg.modelo === 'cacau_pingo') {
          let m1 = 100000 + mult
          let m2 = 105000 + mult
          // Meses futuros de 2026 (apenas jan..mai têm realizado na fixture, jun..dez são futuros)
          let fatLiq = ano === 2026 ? (m <= 4 ? 98000 + mult : 0) : 98000 + mult
          let tickets = ano === 2026 ? (m <= 4 ? 1200 : 0) : 1200
          let tm = ano === 2026 ? (m <= 4 ? 81.67 : 0) : 81.67

          // Casos reais de batimento
          if (cfg.nome === 'L1' && ano === 2022 && m === 0) {
            m1 = 115000
            m2 = 120750
            fatLiq = 148971.14
            tickets = 5675
            tm = 26.25
          } else if (cfg.nome === 'L1' && ano === 2026 && m === 0) {
            m1 = 278800
            m2 = 290000
            fatLiq = 272157
            tickets = 7773
            tm = 35.01
          } else if (cfg.nome === 'L6' && ano === 2022 && m === 0) {
            m1 = 95000
            m2 = 99750
            fatLiq = 121662.13
            tickets = 9776
            tm = 12.45
          }

          matrizAba.push([nomeMes, yy, m1, m2, fatLiq, '105%', tickets, '100%', tm, '100%'])
        } else if (cfg.modelo === 'under_down') {
          let m1 = 80000 + mult
          let m2 = 85000 + mult
          let m3 = 90000 + mult
          let fatLiq = ano === 2026 ? 0 : 75000 + mult
          let tickets = ano === 2026 ? 0 : 250
          let tm = ano === 2026 ? 0 : 300.0
          let descVal = ano === 2026 ? 0 : 5000
          let descPerc = ano === 2026 ? 0 : 6.25

          // Valores literais da planilha real 12.METAS
          if (ano === 2022 && m === 0) {
            m1 = 0
            m2 = 0
            m3 = 0
            fatLiq = 68978.21
            tickets = 212
            tm = 415.53
            descVal = 16805
            descPerc = 0.243627661547031
          } else if (ano === 2026 && m === 0) {
            m1 = 180000
            m2 = 190000
            m3 = 200000
            fatLiq = 150600
            tickets = 269
            tm = 559.851301115242
            descVal = 27418
            descPerc = 0.182058432934927
          }

          matrizAba.push([
            nomeMes,
            yy,
            m1,
            m2,
            m3,
            fatLiq,
            '102%',
            tickets,
            '100%',
            tm,
            '100%',
            descVal,
            descPerc,
          ])
        } else {
          // havaianas
          let m1 = 90000 + mult
          let m2 = 95000 + mult
          let m3 = 100000 + mult
          let fatLiq = ano === 2026 ? 0 : 88473
          let vol = ano === 2026 ? 0 : 1753
          let tickets = ano === 2026 ? 0 : 1350
          let pm = ano === 2026 ? 0 : 50.47
          let tm = ano === 2026 ? 0 : 65.54
          let pa = ano === 2026 ? 0 : 1.3

          // Valores literais da planilha real 12.METAS
          if (cfg.nome === 'L4' && ano === 2022 && m === 0) {
            m1 = 0
            m2 = 0
            m3 = 0
            fatLiq = 88473
            vol = 1753
            tickets = 1350
            pm = 50.47
            tm = 65.54
            pa = 1.3
          } else if (cfg.nome === 'L4' && ano === 2026 && m === 0) {
            m1 = 130000
            m2 = 135000
            m3 = 140000
            fatLiq = 132933
            vol = 2085
            tickets = 1877
            pm = 63.7568345323741
            tm = 70.8220564730954
            pa = 1.11081513052744
          } else if (cfg.nome === 'L9' && ano === 2026 && m === 0) {
            m1 = 40000
            m2 = 42500
            m3 = 45000
            fatLiq = 42547
            vol = 726
            tickets = 660
            pm = 58.6046831955923
            tm = 64.4651515151515
            pa = 1.1
          } else if (cfg.nome === 'L10' && ano === 2026 && m === 0) {
            m1 = 45000
            m2 = 47500
            m3 = 50000
            fatLiq = 59689
            vol = 935
            tickets = 742
            pm = 63.8385026737968
            tm = 80.4433962264151
            pa = 1.26010781671159
          }

          matrizAba.push([
            nomeMes,
            yy,
            m1,
            m2,
            m3,
            fatLiq,
            '104%',
            vol,
            '100%',
            tickets,
            '100%',
            pm,
            '100%',
            tm,
            '100%',
            pa,
            '100%',
          ])
        }
      }
    }

    const ws = XLSX.utils.aoa_to_sheet(matrizAba)
    XLSX.utils.book_append_sheet(wb, ws, cfg.nome)
  }

  // Adiciona aba de instruções que deve ser ignorada
  const wsInst = XLSX.utils.aoa_to_sheet([['Instruções gerais'], ['Não preencher totais manuais']])
  XLSX.utils.book_append_sheet(wb, wsInst, 'Instruções')

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
}
