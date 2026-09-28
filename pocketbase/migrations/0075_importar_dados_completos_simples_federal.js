// Importação completa da planilha de Controle do Simples Federal (3.controle-do-simples-federal-e8519.xlsx)
// Popula 11 lojas x 19 competências (jan/2025 a jul/2026) = 209 registros em darf_simples_mensais
// e 11 metas fiscais em metas_fiscais_cnpj com teto R$ 4.800.000,00 e RBT12.
// Idempotente via upsert direto no SQLite.

migrate(
  (app) => {
    const dadosLojas = [
      {
        key: 'L1',
        codigo: 'Loja 01',
        empresaCnpj: '14.497.797/0001-99',
        meta2026: 5400000,
        rbt12: 5139487.62,
        socios: 'Cintia(99%)ADM / Lourdes(1%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 257884.82, imp: 1923.88 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 240010.16, imp: 0 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 401155.95, imp: 33604.92 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 1104906.53, imp: 143677.12 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 374928.05, imp: 25786.46 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 349788.3, imp: 68173.2 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 312073.31, imp: 19748.9 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 317635.68, imp: 18598.33 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 278461.21, imp: 32135.48 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 306164.63, imp: 13931.24 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 381601.76, imp: 13826.05 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 959460.37, imp: 79622.34 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 274179.89, imp: 9901.91 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 266070.4, imp: 9711.57 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 625040.89, imp: 52519.67 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 726297.49, imp: 26528.82 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 364035.69, imp: 13554.38 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 335390.17, imp: 64151.12 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 305149.44, imp: 32494.23 },
        ],
      },
      {
        key: 'L2',
        codigo: 'Loja 02',
        empresaCnpj: '15.380.688/0001-50',
        meta2026: 2000000,
        rbt12: 1894979.2,
        socios: 'Marcelo(99%) / Sandra(1%)ADM',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 79476.16, imp: 5399.51 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 72497.19, imp: 4873.44 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 125600.87, imp: 8664.55 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 459531.6, imp: 24572.59 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 108778.62, imp: 7126.62 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 113623.02, imp: 7586.9 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 88491.36, imp: 5884.18 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 100179.5, imp: 6656.41 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 88229.78, imp: 5820.88 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 100709.62, imp: 6659.95 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 106537.23, imp: 6882.44 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 373424.61, imp: 24093.21 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 76200.26, imp: 4777.02 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 81459.26, imp: 5233.91 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 309742.63, imp: 19504.4 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 295625.04, imp: 19183.85 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 125129.92, imp: 8072.84 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 135284.19, imp: 8863.23 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 102457.16, imp: 6780.15 },
        ],
      },
      {
        key: 'L3',
        codigo: 'Loja 03',
        empresaCnpj: '16.923.729/0001-70',
        meta2026: 2000000,
        rbt12: 1803390.84,
        socios: 'Manuella(1%)ADM / Mateus(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 114436.01, imp: 11111.31 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 128055.7, imp: 12564.69 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 137963.0, imp: 13627.14 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 122175.9, imp: 12143.12 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 192188.39, imp: 19281.48 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 190944.04, imp: 19392.36 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 176045.85, imp: 18042.88 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 154428.25, imp: 15925.49 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 158700.0, imp: 16309.88 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 146052.0, imp: 14978.6 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 151360.9, imp: 15463.33 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 413022.54, imp: 41922.97 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 100658.36, imp: 10046.17 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 95232.3, imp: 9602.42 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 122344.97, imp: 12195.37 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 121569.76, imp: 12131.67 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 117877.3, imp: 11761.67 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 122141.85, imp: 11985.54 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 100002.61, imp: 10097.77 },
        ],
      },
      {
        key: 'L4',
        codigo: 'Loja 04',
        empresaCnpj: '39.780.915/0001-00',
        meta2026: 2000000,
        rbt12: 1910111.46,
        socios: 'Carol(1%)ADM / Murilo(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 128804.39, imp: 12308.72 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 104784.19, imp: 10041.94 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 112485.92, imp: 10803.78 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 84233.81, imp: 8113.88 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 120798.76, imp: 11660.14 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 80476.69, imp: 7778.24 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 93854.06, imp: 9051.04 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 112738.58, imp: 10830.42 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 107700.92, imp: 10280.92 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 119653.97, imp: 11314.12 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 206818.85, imp: 19560.26 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 604289.5, imp: 57645.59 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 132490.85, imp: 12782.81 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 99764.09, imp: 9634.4 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 92218.54, imp: 8932.38 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 109810.11, imp: 10536.18 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 123777.44, imp: 12099.47 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 92374.68, imp: 8925.74 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 108473.93, imp: 10487.64 },
        ],
      },
      {
        key: 'L5',
        codigo: 'Loja 05',
        empresaCnpj: '18.529.408/0001-10',
        meta2026: 2250000,
        rbt12: 2107651.5,
        socios: 'Marcelo(99%) / Lucas(1%)ADM',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 114106.87, imp: 8145.4 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 97615.53, imp: 6943.09 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 159539.57, imp: 12420.5 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 516220.91, imp: 26616.46 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 161835.09, imp: 11036.35 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 153140.61, imp: 10686.39 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 130285.01, imp: 9265.08 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 138025.13, imp: 9705.65 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 106315.94, imp: 7499.8 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 134907.41, imp: 9568.4 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 153970.39, imp: 10577.82 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 340882.81, imp: 23392.84 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 108493.56, imp: 7423.97 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 113217.39, imp: 7580.2 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 286594.46, imp: 18795.06 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 380818.55, imp: 25127.78 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 96116.15, imp: 11551.72 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 103951.46, imp: 10846.96 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 144358.25, imp: 10406.86 },
        ],
      },
      {
        key: 'L6',
        codigo: 'Loja 06',
        empresaCnpj: '24.703.991/0001-37',
        meta2026: 1100000,
        rbt12: 1041429.17,
        socios: 'Manuella(1%)ADM / Mateus(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 87800.73, imp: 5138.01 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 77342.24, imp: 4468.65 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 71568.61, imp: 4140.94 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 68868.35, imp: 5476.89 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 98765.97, imp: 8395.85 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 93285.78, imp: 5684.06 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 103320.41, imp: 6291.55 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 76881.12, imp: 4639.78 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 73323.56, imp: 4346.57 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 83870.22, imp: 5031.7 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 80156.88, imp: 4766.49 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 76583.62, imp: 4532.36 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 81337.5, imp: 4785.3 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 88256.94, imp: 5087.95 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 81365.29, imp: 4832.61 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 74354.26, imp: 619.55 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 117771.95, imp: 6981.96 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 96267.9, imp: 5651.84 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 111259.93, imp: 6571.45 },
        ],
      },
      {
        key: 'L7',
        codigo: 'Loja 07',
        empresaCnpj: '25.159.006/0001-37',
        meta2026: 1850000,
        rbt12: 1733568.47,
        socios: 'Sandra(99%) / Lucas(1%)ADM',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 79743.23, imp: 5198.32 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 69721.94, imp: 4415.71 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 115865.06, imp: 7573.22 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 379393.23, imp: 19323.22 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 123794.99, imp: 7603.41 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 129414.69, imp: 8153.76 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 93551.39, imp: 5809.96 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 101580.65, imp: 6276.35 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 89134.69, imp: 5569.99 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 107386.94, imp: 6725.94 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 109987.6, imp: 6764.75 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 381562.61, imp: 23952.7 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 76068.16, imp: 4668.48 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 77321.67, imp: 4736.55 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 197711.66, imp: 11890.28 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 247901.1, imp: 14849.86 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 123329.83, imp: 7718.14 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 125509.11, imp: 8063.43 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 96074.45, imp: 6083.15 },
        ],
      },
      {
        key: 'L8',
        codigo: 'Loja 08',
        empresaCnpj: '43.960.410/0001-97',
        meta2026: 1300000,
        rbt12: 1222155.43,
        socios: 'Thaisa(1%)ADM / Murilo(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 61487.41, imp: 3875.44 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 48346.47, imp: 3011.27 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 83779.31, imp: 5679.27 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 312380.82, imp: 15536.84 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 96989.17, imp: 5837.1 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 86773.22, imp: 5265.4 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 69119.31, imp: 4273.76 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 82542.9, imp: 5097.85 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 73932.25, imp: 4546.49 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 74372.02, imp: 4563.57 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 76204.19, imp: 4599.31 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 204697.2, imp: 12301.53 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 53127.15, imp: 3148.33 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 46943.51, imp: 2748.31 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 131727.0, imp: 7598.63 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 201986.6, imp: 11909.53 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 96116.15, imp: 5631.55 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 103951.46, imp: 6100.6 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 76555.0, imp: 4538.48 },
        ],
      },
      {
        key: 'L9',
        codigo: 'Loja 09',
        empresaCnpj: '43.872.256/0001-00',
        meta2026: 800000,
        rbt12: 755510.49,
        socios: 'Carol(1%)ADM / Murilo(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 40820.76, imp: 3183.6 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 35084.14, imp: 2725.54 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 40186.51, imp: 3140.36 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 30352.06, imp: 2382.84 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 41254.11, imp: 3249.38 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 30822.25, imp: 2397.54 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 30398.61, imp: 2357.84 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 38166.24, imp: 2928.25 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 53964.1, imp: 4103.66 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 55024.25, imp: 4407.02 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 73345.67, imp: 5512.9 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 258295.88, imp: 19539.38 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 42457.67, imp: 3219.97 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 34942.47, imp: 2646.36 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 37298.49, imp: 2833.06 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 38358.4, imp: 2904.31 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 46554.53, imp: 3598.78 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 36463.23, imp: 2793.63 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 40639.56, imp: 3100.83 },
        ],
      },
      {
        key: 'L10',
        codigo: 'Loja 10',
        empresaCnpj: '46.924.736/0001-57',
        meta2026: 800000,
        rbt12: 760179.74,
        socios: 'Carol(1%)ADM / Murilo(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 43960.18, imp: 3276.94 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 40111.29, imp: 2991.17 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 46780.33, imp: 3500.87 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 37843.74, imp: 2844.51 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 44030.42, imp: 3318.23 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 27081.29, imp: 2042.69 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 32610.27, imp: 2449.26 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 38477.6, imp: 2871.62 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 45734.51, imp: 3398.35 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 49299.63, imp: 3639.77 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 70717.98, imp: 5230.3 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 225166.56, imp: 16716.49 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 61239.76, imp: 4608.36 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 45465.59, imp: 3442.91 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 39582.86, imp: 3013.71 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 47382.78, imp: 3585.88 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 56458.01, imp: 4338.87 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 40009.93, imp: 3064.41 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 40644.53, imp: 3134.23 },
        ],
      },
      {
        key: 'L11',
        codigo: 'Loja 11',
        empresaCnpj: '66.799.813/0001-00',
        meta2026: 250000,
        rbt12: 52964.44,
        socios: 'Thaisa(1%)ADM / Mateus(99%)',
        meses: [
          { comp: '2025-01', ano: 2025, mes: 1, fat: 0, imp: 0 },
          { comp: '2025-02', ano: 2025, mes: 2, fat: 0, imp: 0 },
          { comp: '2025-03', ano: 2025, mes: 3, fat: 0, imp: 0 },
          { comp: '2025-04', ano: 2025, mes: 4, fat: 0, imp: 0 },
          { comp: '2025-05', ano: 2025, mes: 5, fat: 0, imp: 0 },
          { comp: '2025-06', ano: 2025, mes: 6, fat: 0, imp: 0 },
          { comp: '2025-07', ano: 2025, mes: 7, fat: 0, imp: 0 },
          { comp: '2025-08', ano: 2025, mes: 8, fat: 0, imp: 0 },
          { comp: '2025-09', ano: 2025, mes: 9, fat: 0, imp: 0 },
          { comp: '2025-10', ano: 2025, mes: 10, fat: 0, imp: 0 },
          { comp: '2025-11', ano: 2025, mes: 11, fat: 0, imp: 0 },
          { comp: '2025-12', ano: 2025, mes: 12, fat: 0, imp: 0 },
          { comp: '2026-01', ano: 2026, mes: 1, fat: 0, imp: 0 },
          { comp: '2026-02', ano: 2026, mes: 2, fat: 0, imp: 0 },
          { comp: '2026-03', ano: 2026, mes: 3, fat: 0, imp: 0 },
          { comp: '2026-04', ano: 2026, mes: 4, fat: 0, imp: 0 },
          { comp: '2026-05', ano: 2026, mes: 5, fat: 0, imp: 0 },
          { comp: '2026-06', ano: 2026, mes: 6, fat: 12102.98, imp: 139.84 },
          { comp: '2026-07', ano: 2026, mes: 7, fat: 40861.46, imp: 1162.91 },
        ],
      },
    ]

    const darfCol = app.findCollectionByNameOrId('darf_simples_mensais')
    const metasFiscaisCol = app.findCollectionByNameOrId('metas_fiscais_cnpj')

    for (let i = 0; i < dadosLojas.length; i++) {
      const dLoja = dadosLojas[i]
      let lojaRec = null
      try {
        lojaRec = app.findFirstRecordByData('lojas', 'codigo', dLoja.codigo)
      } catch (_) {
        try {
          const porNum = app.findRecordsByFilter('lojas', `codigo ~ {:c}`, '', 1, 0, {
            c: dLoja.codigo,
          })
          if (porNum && porNum.length > 0) lojaRec = porNum[0]
        } catch (_) {}
      }

      if (!lojaRec) {
        console.warn('Loja não encontrada para importação:', dLoja.codigo)
        continue
      }

      const lojaId = lojaRec.id
      const empresaId = lojaRec.getString('empresa_id') || ''

      // 1. Gravar/atualizar os 19 meses em darf_simples_mensais
      for (let m = 0; m < dLoja.meses.length; m++) {
        const item = dLoja.meses[m]
        let darfRecord = null
        try {
          const achados = app.findRecordsByFilter(
            'darf_simples_mensais',
            `loja_id = {:lid} && competencia = {:comp}`,
            '',
            1,
            0,
            { lid: lojaId, comp: item.comp },
          )
          if (achados && achados.length > 0) {
            darfRecord = achados[0]
          }
        } catch (_) {}

        if (!darfRecord) {
          darfRecord = new Record(darfCol)
          darfRecord.set('loja_id', lojaId)
          darfRecord.set('competencia', item.comp)
          darfRecord.set('ano', item.ano)
          darfRecord.set('mes', item.mes)
        }

        if (empresaId) darfRecord.set('empresa_id', empresaId)

        let mesProx = item.mes + 1
        let anoProx = item.ano
        if (mesProx > 12) {
          mesProx = 1
          anoProx++
        }
        const mesProxStr = mesProx < 10 ? '0' + mesProx : '' + mesProx
        darfRecord.set('data_vencimento', `${anoProx}-${mesProxStr}-20`)
        darfRecord.set('mes_pagamento', `${anoProx}-${mesProxStr}`)

        darfRecord.set('faturamento_base', item.fat)
        darfRecord.set('valor_impostos', item.imp)
        const aliq = item.fat > 0 ? Math.round((item.imp / item.fat) * 1000000) / 10000 : 0
        darfRecord.set('aliquota_efetiva', aliq)
        darfRecord.set('origem_dados', '3.controle-do-simples-federal-e8519.xlsx')

        app.save(darfRecord)
      }

      // 2. Gravar metas fiscais por CNPJ / Empresa (ano 2026)
      if (empresaId) {
        let metaRecord = null
        try {
          const achadosMeta = app.findRecordsByFilter(
            'metas_fiscais_cnpj',
            `empresa_id = {:eid} && ano = 2026`,
            '',
            1,
            0,
            { eid: empresaId },
          )
          if (achadosMeta && achadosMeta.length > 0) {
            metaRecord = achadosMeta[0]
          }
        } catch (_) {}

        if (!metaRecord) {
          metaRecord = new Record(metasFiscaisCol)
          metaRecord.set('empresa_id', empresaId)
          metaRecord.set('ano', 2026)
        }

        metaRecord.set('loja_id', lojaId)
        metaRecord.set('meta_fiscal_anual', dLoja.meta2026)
        metaRecord.set('teto_rbt12', 4800000)
        metaRecord.set('fonte_faturamento', 'metas')
        metaRecord.set('socios_participacao', dLoja.socios)
        metaRecord.set('observacoes', `RBT12 Planilha ref: ${dLoja.rbt12}`)

        app.save(metaRecord)
      }
    }
  },
  (app) => {
    // Reversão
    try {
      app
        .db()
        .newQuery(
          "DELETE FROM darf_simples_mensais WHERE origem_dados = '3.controle-do-simples-federal-e8519.xlsx'",
        )
        .execute()
    } catch (_) {}
  },
)
