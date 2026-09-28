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
        'PE',
        'M1',
        'M2',
        'M3',
        'Fat Liq',
        '%ano',
        'Qtde Ticket',
        '% Ticket',
        'TM',
        'Desconto R$',
        '% Desconto',
      ])
    } else {
      matrizAba.push([
        'Mês',
        'Ano',
        'PE',
        'M1',
        'M2',
        'M3',
        'Fat Liq',
        '%ano',
        'Qtde Ticket',
        '% Qtde Ticket',
        'TM',
        'PIN',
        'PM',
        'P/A',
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
          let fatLiq = ano === 2026 ? 0 : 98000 + mult
          let tickets = ano === 2026 ? 0 : 1200
          let tm = ano === 2026 ? 0 : 81.67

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
          let pe = 60000 + mult
          let m1 = 80000 + mult
          let m2 = 85000 + mult
          let m3 = 90000 + mult
          let fatLiq = ano === 2026 ? 0 : 75000 + mult
          let tickets = ano === 2026 ? 0 : 250
          let tm = ano === 2026 ? 0 : 300.0
          let descVal = ano === 2026 ? 0 : 5000
          let descPerc = ano === 2026 ? 0 : 6.25

          if (ano === 2022 && m === 0) {
            pe = 55000
            m1 = 65000
            m2 = 70000
            m3 = 75000
            fatLiq = 68978.21
            tickets = 212
            tm = 415.53
            descVal = 16805
            descPerc = 24.36
          } else if (ano === 2026 && m === 0) {
            pe = 170000
            m1 = 185000
            m2 = 194250
            m3 = 205000
            fatLiq = 0
            tickets = 0
            tm = 0
            descVal = 0
            descPerc = 0
          }

          matrizAba.push([
            nomeMes,
            yy,
            pe,
            m1,
            m2,
            m3,
            fatLiq,
            '102%',
            tickets,
            '100%',
            tm,
            descVal,
            descPerc,
          ])
        } else {
          // havaianas
          let pe = 70000 + mult
          let m1 = 90000 + mult
          let m2 = 95000 + mult
          let m3 = 100000 + mult
          let fatLiq = ano === 2026 ? 0 : 88473
          let tickets = ano === 2026 ? 0 : 1350
          let tm = ano === 2026 ? 0 : 65.54
          let vol = ano === 2026 ? 0 : 1753
          let pm = ano === 2026 ? 0 : 50.47
          let pa = ano === 2026 ? 0 : 1.3

          if (ano === 2025 && m === 0) {
            pe = 135000
            m1 = 148000
            m2 = 153000
            m3 = 156000
            fatLiq = 156000
            tickets = 1940
            tm = 80.41
            vol = 2160
            pm = 72.22
            pa = 1.11
          } else if (ano === 2026 && m === 0) {
            pe = 110000
            m1 = 120000
            m2 = 126000
            m3 = 132000
            fatLiq = 0
            tickets = 0
            tm = 0
            vol = 0
            pm = 0
            pa = 0
          }

          matrizAba.push([
            nomeMes,
            yy,
            pe,
            m1,
            m2,
            m3,
            fatLiq,
            '104%',
            tickets,
            '100%',
            tm,
            vol,
            pm,
            pa,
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
