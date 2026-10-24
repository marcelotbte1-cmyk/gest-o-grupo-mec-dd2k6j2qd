/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Migração 0164: Consolidação definitiva do Catálogo /despesas
    // Regra: Somente os grupos, descrições e fornecedores da planilha oficial valem.
    // Preservação estrita dos totais por loja × mês centavo a centavo (auditoria pré e pós).

    const CONECTIVOS = ['de', 'da', 'do', 'dos', 'das', 'e', 'para', 'com']
    const SIGLAS = [
      'cmv',
      'mei',
      'cnpj',
      'cpf',
      'fgts',
      'inss',
      'dre',
      'ilo',
      'darf',
      'simples',
      'irpj',
      'csll',
      'pis',
      'cofins',
      'lvl',
      'ecad',
      'acit',
      'ecf',
      'vidi',
      'oms',
      'ibac',
      'amc',
      'ea',
      'sp',
    ]

    const capitalizarPalavra = (palavra, idx) => {
      if (!palavra) return ''
      const lower = palavra.toLowerCase()
      if (idx > 0 && CONECTIVOS.includes(lower)) return lower
      if (/^[0-9]+$/.test(palavra)) return palavra
      if (palavra.includes('.') && palavra.length <= 5) return palavra.toUpperCase()
      if (SIGLAS.includes(lower)) return lower.toUpperCase()

      if (lower.includes('-')) {
        return lower
          .split('-')
          .map((sub, sIdx) => {
            if ((idx > 0 || sIdx > 0) && CONECTIVOS.includes(sub)) return sub
            if (SIGLAS.includes(sub)) return sub.toUpperCase()
            return sub.charAt(0).toUpperCase() + sub.slice(1)
          })
          .join('-')
      }

      if (lower.includes('/')) {
        return lower
          .split('/')
          .map((sub, sIdx) => {
            if ((idx > 0 || sIdx > 0) && CONECTIVOS.includes(sub)) return sub
            if (SIGLAS.includes(sub)) return sub.toUpperCase()
            return sub.charAt(0).toUpperCase() + sub.slice(1)
          })
          .join('/')
      }

      return lower.charAt(0).toUpperCase() + lower.slice(1)
    }

    const capitalizarTitulo = (texto) => {
      if (!texto) return ''
      const palavras = String(texto).trim().split(/\s+/)
      return palavras
        .map((p, idx) => {
          if (!p) return ''
          const m = p.match(/^(\(?)(.*?)(\)?)$/)
          if (m && (m[1] || m[3])) {
            const pre = m[1]
            const core = m[2]
            const post = m[3]
            if (!core) return p
            return pre + capitalizarPalavra(core, idx === 0 && !pre ? 0 : 1) + post
          }
          return capitalizarPalavra(p, idx)
        })
        .filter(Boolean)
        .join(' ')
    }

    const normalizarChave = (str) => {
      if (!str) return ''
      return String(str)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '')
    }

    // Catálogo oficial de itens e descrições extraído da planilha de despesas (0162)
    // O grupo "Serviços/Consumo" da planilha passa a ser unificado no grupo oficial "Consumo".
    const CATALOGO_ITENS = [
      { cod: '100', grupo: 'Consumo', desc: 'Água (Serviço de Abastecimento)' },
      { cod: '100', grupo: 'Consumo', desc: 'Água (Consumo de Loja e Clientes)' },
      { cod: '100', grupo: 'Consumo', desc: 'Energia Elétrica' },
      { cod: '100', grupo: 'Consumo', desc: 'Telefone Loja (Fixo/Celular)' },
      { cod: '100', grupo: 'Consumo', desc: 'Pacote Internet' },
      { cod: '100', grupo: 'Consumo', desc: 'Mensalidade Sistema PDV' },
      { cod: '100', grupo: 'Consumo', desc: 'Sistema de Finanças / F360' },
      { cod: '100', grupo: 'Consumo', desc: 'Mensalidade OMS - Omnichannel' },
      { cod: '100', grupo: 'Consumo', desc: 'Contador' },
      { cod: '100', grupo: 'Consumo', desc: 'Gás de Cozinha' },
      { cod: '100', grupo: 'Consumo', desc: 'Seguros' },
      { cod: '100', grupo: 'Consumo', desc: 'Mensalidade VIDI' },
      { cod: '100', grupo: 'Consumo', desc: 'Mensalidade SEED Digital' },
      { cod: '100', grupo: 'Consumo', desc: 'Mensalidade Vitrine Retail' },
      { cod: '100', grupo: 'Consumo', desc: 'Faxineira - Limpeza Vitrine' },
      { cod: '100', grupo: 'Consumo', desc: 'Material de Limpeza' },
      { cod: '100', grupo: 'Consumo', desc: 'Material de Apoio' },
      { cod: '100', grupo: 'Consumo', desc: 'Embalagens' },
      { cod: '100', grupo: 'Consumo', desc: 'Material Descartável/Embalagens' },
      { cod: '100', grupo: 'Consumo', desc: 'Gráfica/Adesivos/Vitrine' },
      { cod: '100', grupo: 'Consumo', desc: 'Material de Escritório' },
      { cod: '100', grupo: 'Consumo', desc: 'Bobina ECF/Talão Nota Fiscal' },
      { cod: '100', grupo: 'Consumo', desc: 'Dedetização' },
      { cod: '100', grupo: 'Consumo', desc: 'Correio/Cartório' },
      { cod: '100', grupo: 'Consumo', desc: 'Despesas Jurídicas' },
      { cod: '100', grupo: 'Consumo', desc: 'Ar Condicionado' },
      { cod: '100', grupo: 'Consumo', desc: 'Outros (Consumo)' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Juros sobre Empréstimos Bancários' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Hipoteca, Seguro Fiança etc' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Taxa sobre Antecipação de Recebiveis' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Juros e Multas sobre Atraso de Boletos' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Outros (Despesas Financeiras)' },
      { cod: '300', grupo: 'Divulgação', desc: 'Aromatização da Loja' },
      { cod: '300', grupo: 'Divulgação', desc: 'Rateio de Publicidade Cacau Show' },
      { cod: '300', grupo: 'Divulgação', desc: 'Banner Digital + Rádio (Sonorização de Loja)' },
      { cod: '300', grupo: 'Divulgação', desc: 'Mercadoria para Degustação' },
      { cod: '300', grupo: 'Divulgação', desc: 'Brindes, Sorteios e Semelhantes' },
      { cod: '300', grupo: 'Divulgação', desc: 'Rádio - Gomus (Sonorização)' },
      { cod: '300', grupo: 'Divulgação', desc: 'Embalagem OMNI' },
      { cod: '300', grupo: 'Divulgação', desc: 'ECAD' },
      { cod: '300', grupo: 'Divulgação', desc: 'Divulgação Mídias Digitais' },
      { cod: '300', grupo: 'Divulgação', desc: 'Divulgação de Influencer' },
      { cod: '300', grupo: 'Divulgação', desc: 'Material de Divulgação IBAC' },
      { cod: '300', grupo: 'Divulgação', desc: 'Precificadores' },
      { cod: '300', grupo: 'Divulgação', desc: 'Material de Comunicação Interna' },
      { cod: '300', grupo: 'Divulgação', desc: 'Coquetéis' },
      { cod: '300', grupo: 'Divulgação', desc: 'Publicidade/Mkt' },
      { cod: '400', grupo: 'Funcionários', desc: 'Salários Fixos' },
      { cod: '400', grupo: 'Funcionários', desc: 'Horas Extras' },
      { cod: '400', grupo: 'Funcionários', desc: 'Salários Temporários' },
      { cod: '400', grupo: 'Funcionários', desc: 'Cesta Básica (Alelo)' },
      { cod: '400', grupo: 'Funcionários', desc: 'Alimentação' },
      { cod: '400', grupo: 'Funcionários', desc: 'Vale Transporte' },
      { cod: '400', grupo: 'Funcionários', desc: 'Ajuda de Custo Combustível' },
      { cod: '400', grupo: 'Funcionários', desc: 'Férias' },
      { cod: '400', grupo: 'Funcionários', desc: '13º Salário' },
      { cod: '400', grupo: 'Funcionários', desc: 'Prêmios e Comissões' },
      { cod: '400', grupo: 'Funcionários', desc: 'Bonificação Motivacional' },
      { cod: '400', grupo: 'Funcionários', desc: 'FGTS' },
      { cod: '400', grupo: 'Funcionários', desc: 'INSS Funcionários' },
      { cod: '400', grupo: 'Funcionários', desc: 'Assistência Médica/Odontológica' },
      { cod: '400', grupo: 'Funcionários', desc: 'Seguro de Vida Funcionários' },
      { cod: '400', grupo: 'Funcionários', desc: 'Farmácia' },
      { cod: '400', grupo: 'Funcionários', desc: 'Uniforme' },
      { cod: '400', grupo: 'Funcionários', desc: 'Sindicato' },
      { cod: '400', grupo: 'Funcionários', desc: 'Exame Médico' },
      { cod: '400', grupo: 'Funcionários', desc: 'Cursos e Treinamentos' },
      { cod: '400', grupo: 'Funcionários', desc: 'Multa Rescisória (Rescisão Contratual)' },
      { cod: '400', grupo: 'Funcionários', desc: 'Cesta Show - Alelo' },
      { cod: '400', grupo: 'Funcionários', desc: 'Outros (Funcionários) - RV' },
      { cod: '500', grupo: 'Impostos', desc: 'IPI (Cacau Show)' },
      { cod: '500', grupo: 'Impostos', desc: 'ST (Cacau Show)' },
      { cod: '500', grupo: 'Impostos', desc: 'Diferença de Alíquota do ICMS' },
      { cod: '500', grupo: 'Impostos', desc: 'DARF' },
      { cod: '500', grupo: 'Impostos', desc: 'Imposto sobre Venda (Lucro Pres / Real)' },
      { cod: '500', grupo: 'Impostos', desc: 'COFINS' },
      { cod: '500', grupo: 'Impostos', desc: 'PIS' },
      { cod: '500', grupo: 'Impostos', desc: 'IRPJ (DARF)' },
      { cod: '500', grupo: 'Impostos', desc: 'CSLL' },
      { cod: '501', grupo: 'Impostos', desc: 'ISS' },
      { cod: '500', grupo: 'Impostos', desc: 'Outros (Impostos)' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Fixo Loja' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Percentual' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: '13° Aluguel' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Condomínio' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Fundo de Promoção' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Estoque Extra' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Ponto Extra' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'IPTU' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Fundo de Reserva' },
      { cod: '700', grupo: 'Manutenção', desc: 'Alvenaria, Pintura, Hidráulica' },
      { cod: '700', grupo: 'Manutenção', desc: 'Elétrica' },
      { cod: '700', grupo: 'Manutenção', desc: 'Móveis' },
      { cod: '700', grupo: 'Manutenção', desc: 'Informática' },
      { cod: '700', grupo: 'Manutenção', desc: 'Ar Condicionado' },
      { cod: '700', grupo: 'Manutenção', desc: 'Costureira/Lavanderia' },
      { cod: '700', grupo: 'Manutenção', desc: 'Chaveiro' },
      { cod: '700', grupo: 'Manutenção', desc: 'Outros (Manutenção)' },
      { cod: '800', grupo: 'Diversos', desc: 'Outros (Diversos)' },
      { cod: '900', grupo: 'Perdas', desc: 'Perdas de Mercadorias em Geral' },
      { cod: '900', grupo: 'Perdas', desc: 'Notas Falsas' },
      { cod: '900', grupo: 'Perdas', desc: 'Outros (Perdas)' },
      { cod: '900', grupo: 'Perdas', desc: 'Ajuste de Inventário' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxas de Cartão' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxa de Royalties de Café/Fondue' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Aluguel da Máquina de Cartão' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Aluguel da Máquina de Café' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Associação Comercial - ACIT' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Tarifas Municipais/Estaduais' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxas Bancárias' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Outros (Taxas e Tarifas)' },
      { cod: '1100', grupo: 'Transportes', desc: 'Combustível Veículo da Loja' },
      { cod: '1100', grupo: 'Transportes', desc: 'Manutenção Veículo da Loja' },
      { cod: '1100', grupo: 'Transportes', desc: 'Estacionamento' },
      { cod: '1100', grupo: 'Transportes', desc: 'Entrega de Pedidos (Motoboy, Carro, Van)' },
      { cod: '1100', grupo: 'Transportes', desc: 'Fretes' },
      {
        cod: '1100',
        grupo: 'Transportes',
        desc: 'Deslocamentos Compras, Convenções e Treinamentos',
      },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Embalagens Nobel Pack' },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Embalagens de Outros Fornecedores' },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Mat Apoio à Venda (IBAC)' },
      {
        cod: '1400',
        grupo: 'Materiais Não Vendáveis',
        desc: 'Mat Apoio à Venda (Outros Fornecedores)',
      },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Outros (Materiais Não Vendáveis)' },
      { cod: '1500', grupo: 'Imobilizados', desc: 'Aquisição Equipamentos Loja' },
      { cod: '1600', grupo: 'Taxas e-Commerce', desc: 'Taxa iFood (Comissão+Transação)' },
      { cod: '1600', grupo: 'Taxas e-Commerce', desc: 'Taxa iFood (Mensalidade)' },
      { cod: '1600', grupo: 'Taxas e-Commerce', desc: 'Taxa e-Commerce Cacau Show' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Aquamix e Mat Apoio Café' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Embalagens Nobel Pack' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Mat Descartáveis' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Fitas e Laços' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Taxa de Cartões (Planilha)' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Taxa de Mídia de Produtos (LVL)' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Alelo - Renda Variável' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Alelo - Cesta Show' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Taxas Cartão - Planilha' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Outros' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Consórcio' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Cartão de Crédito' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Retiradas / Investimentos' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Plano de Saúde' },
    ]

    const CATALOGO_FORNECEDORES = [
      { nome: 'Ibac', grupo: 'Cacau Show' },
      { nome: 'Ibac-Gelatos e Sobremesas', grupo: 'Cacau Show' },
      { nome: 'Ibac - Páscoa', grupo: 'Cacau Show' },
      { nome: 'Ibac - Natal', grupo: 'Cacau Show' },
      { nome: 'Coca-Cola', grupo: 'Pingo Doce' },
      { nome: 'Mercados Insumos Diversos', grupo: 'Cacau Show' },
      { nome: 'Congelatto Cacau', grupo: 'Cacau Show' },
      { nome: 'Bridor Croissant', grupo: 'Cacau Show' },
      { nome: 'Xodó Pão de Queijo', grupo: 'Cacau Show' },
      { nome: 'Chocodoce', grupo: 'Cacau Show' },
      { nome: 'Casa Valduga', grupo: 'Cacau Show' },
      { nome: 'Br Spply', grupo: 'Cacau Show' },
      { nome: 'Nespresso', grupo: 'Cacau Show' },
      { nome: 'Monouso', grupo: 'Cacau Show' },
      { nome: 'Três Corações', grupo: 'Cacau Show' },
      { nome: 'Oxford Canecas', grupo: 'Cacau Show' },
      { nome: 'Cestas de Vime', grupo: 'Cacau Show' },
      { nome: 'Água Cacau Show', grupo: 'Cacau Show' },
      { nome: 'Fondue Frutas', grupo: 'Cacau Show' },
      { nome: 'Royalties Linha', grupo: 'Cacau Show' },
      { nome: 'Royalties Páscoa', grupo: 'Cacau Show' },
      { nome: 'Royalties Natal', grupo: 'Cacau Show' },
      { nome: 'Royalties DR NCL', grupo: 'Cacau Show' },
      { nome: 'Royalties Café', grupo: 'Cacau Show' },
      { nome: 'AMC', grupo: 'Under Down' },
      { nome: 'Adidas', grupo: 'Under Down' },
      { nome: 'Royalties', grupo: 'Under Down' },
      { nome: 'Guess', grupo: 'Under Down' },
      { nome: 'Reserva (Arezzo)', grupo: 'Under Down' },
      { nome: 'Reserva - Perfumes (Ginga Brands)', grupo: 'Under Down' },
      { nome: 'Dress-To', grupo: 'Under Down' },
      { nome: 'Farm (Me Leva - Agk Densen)', grupo: 'Under Down' },
      { nome: 'Farm (Me Leva - PCF Imp)', grupo: 'Under Down' },
      { nome: 'Royalties Farm - Me Leva', grupo: 'Under Down' },
      { nome: 'Farm (Fábula)', grupo: 'Under Down' },
      { nome: 'Osklen (Terras de Aventura)', grupo: 'Under Down' },
      { nome: 'Shoulder', grupo: 'Under Down' },
      { nome: 'Linda de Morrer', grupo: 'Under Down' },
      { nome: 'Cintos', grupo: 'Under Down' },
      { nome: 'Carteiras', grupo: 'Under Down' },
      { nome: 'Chaveiros EA Presentes', grupo: 'Under Down' },
      { nome: 'Bijouterias', grupo: 'Under Down' },
      { nome: 'Bonés', grupo: 'Under Down' },
      { nome: 'Água Pingo Doce', grupo: 'Pingo Doce' },
      { nome: 'Bolos e Tortas (Mauro)', grupo: 'Pingo Doce' },
      { nome: 'Bolos de Pote', grupo: 'Pingo Doce' },
      { nome: 'Congelatto Pingo Doce', grupo: 'Pingo Doce' },
      { nome: 'Silmor (Pão de Queijo)', grupo: 'Pingo Doce' },
      { nome: 'Suzi (Pão de Queijo)', grupo: 'Pingo Doce' },
      { nome: 'Xodó de Minas (Pão de Queijo)', grupo: 'Pingo Doce' },
      { nome: 'Salgados Giovanni', grupo: 'Pingo Doce' },
      { nome: 'Sorvepan', grupo: 'Pingo Doce' },
      { nome: 'Suco Tropical', grupo: 'Pingo Doce' },
      { nome: 'Chocodoce', grupo: 'Pingo Doce' },
      { nome: 'Ambev', grupo: 'Pingo Doce' },
      { nome: 'Cozinha', grupo: 'Pingo Doce' },
      { nome: 'Panificadora Reis', grupo: 'Pingo Doce' },
      { nome: 'Dolce Gusto', grupo: 'Pingo Doce' },
      { nome: 'Laranja', grupo: 'Pingo Doce' },
      { nome: 'Rodrigo (Morangos)', grupo: 'Pingo Doce' },
      { nome: 'Jonas (Morangos)', grupo: 'Pingo Doce' },
      { nome: 'Salgados (Carla)', grupo: 'Pingo Doce' },
      { nome: 'Torta de Frango (Teresinha)', grupo: 'Pingo Doce' },
      { nome: 'Bom Bocado', grupo: 'Pingo Doce' },
      { nome: 'Dorivale', grupo: 'Pingo Doce' },
      { nome: 'Mercado Livre', grupo: 'Pingo Doce' },
      { nome: 'Balas de Coco', grupo: 'Pingo Doce' },
      { nome: 'Trufa da Ana', grupo: 'Pingo Doce' },
    ]

    // Mapeamentos de grupos espúrios / criados pelo importador para os grupos oficiais
    const DEPARA_GRUPOS = {
      servicosconsumo: 'Consumo',
      consumo: 'Consumo',
      despesasdiversas: 'Diversos',
      taxas: 'Taxas e Tarifas',
      taxasetarifas: 'Taxas e Tarifas',
      despesasfinanceiras: 'Despesas Financeiras',
      divulgacao: 'Divulgação',
      funcionarios: 'Funcionários',
      impostos: 'Impostos',
      custodeocupacao: 'Custo de Ocupação',
      manutencao: 'Manutenção',
      diversos: 'Diversos',
      perdas: 'Perdas',
      transportes: 'Transportes',
      materiaisnaovendaveis: 'Materiais Não Vendáveis',
      imobilizados: 'Imobilizados',
      taxasecommerce: 'Taxas e-Commerce',
      despesasoff: 'Despesas Off',
      despesassocios: 'Despesas Sócios',
    }

    // =========================================================================
    // ETAPA 0: AUDITORIA PRÉVIA DE TOTAIS POR LOJA × MÊS (CENTAVO A CENTAVO)
    // =========================================================================
    const totaisAntes = {}
    let somaGeralAntes = 0
    let totalLancsAntes = 0

    const lancsOrig = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)
    totalLancsAntes = lancsOrig.length

    for (let i = 0; i < lancsOrig.length; i++) {
      const l = lancsOrig[i]
      const lojaId = l.getString('loja_id')
      const comp =
        l.getString('competencia') ||
        l.getInt('ano') + '-' + String(l.getInt('mes')).padStart(2, '0')
      const val = l.getFloat('valor')
      const chave = lojaId + '||' + comp
      totaisAntes[chave] = (totaisAntes[chave] || 0) + val
      somaGeralAntes += val
    }
    console.log(
      `[0164] AUDITORIA ANTES: ${totalLancsAntes} lançamentos. Soma total = ${somaGeralAntes.toFixed(2)}`,
    )

    // =========================================================================
    // ETAPA 1: GRUPOS — UNIFICAR, CRIAR OFICIAIS, INATIVAR INVÁLIDOS
    // =========================================================================
    const gruposCol = app.findCollectionByNameOrId('despesas_grupos')
    const todosGrupos = app.findRecordsByFilter('despesas_grupos', '1 = 1', 'nome', 500, 0)

    // Nomes oficiais dos grupos da planilha
    const nomesOficiaisGruposSet = new Set()
    for (const item of CATALOGO_ITENS) {
      nomesOficiaisGruposSet.add(capitalizarTitulo(item.grupo))
    }

    // Mapa chave normalizada -> Record de grupo oficial
    const mapaGrupoOficialPorChave = new Map()
    // Identificar grupo Consumo oficial
    let grupoConsumoRec = null
    let grupoSemIdentificadoRec = null

    for (let i = 0; i < todosGrupos.length; i++) {
      const g = todosGrupos[i]
      const ch = normalizarChave(g.getString('nome'))
      if (ch === 'consumo') {
        grupoConsumoRec = g
      }
      if (ch === 'semgrupoidentificado' || ch === 'semgrupo') {
        grupoSemIdentificadoRec = g
      }
      if (nomesOficiaisGruposSet.has(g.getString('nome'))) {
        mapaGrupoOficialPorChave.set(ch, g)
      }
    }

    // Se o grupo Consumo não existir, cria ou reaproveita
    if (!grupoConsumoRec) {
      const recConsumo = new Record(gruposCol, {
        nome: 'Consumo',
        marca: 'Todas',
        ativo: true,
        ordem: 0,
        observacoes: 'Catálogo oficial de despesas',
      })
      app.save(recConsumo)
      grupoConsumoRec = recConsumo
      mapaGrupoOficialPorChave.set('consumo', recConsumo)
      console.log('[0164] Grupo oficial "Consumo" criado')
    } else {
      grupoConsumoRec.set('nome', 'Consumo')
      grupoConsumoRec.set('ativo', true)
      grupoConsumoRec.set('observacoes', 'Catálogo oficial de despesas')
      app.save(grupoConsumoRec)
      mapaGrupoOficialPorChave.set('consumo', grupoConsumoRec)
    }

    // Garantir criação de todos os grupos oficiais da planilha
    for (const nomeOficial of nomesOficiaisGruposSet) {
      const ch = normalizarChave(nomeOficial)
      let gRec = mapaGrupoOficialPorChave.get(ch)
      if (!gRec) {
        gRec = new Record(gruposCol, {
          nome: nomeOficial,
          marca: 'Todas',
          ativo: true,
          ordem: 0,
          observacoes: 'Catálogo oficial de despesas',
        })
        app.save(gRec)
        mapaGrupoOficialPorChave.set(ch, gRec)
        console.log(`[0164] Grupo oficial criado: ${nomeOficial}`)
      } else {
        if (!gRec.getBool('ativo') || gRec.getString('nome') !== nomeOficial) {
          gRec.set('nome', nomeOficial)
          gRec.set('ativo', true)
          app.save(gRec)
        }
      }
    }

    // Garantir "Sem Grupo Identificado" para exceções
    if (!grupoSemIdentificadoRec) {
      const recSemG = new Record(gruposCol, {
        nome: 'Sem Grupo Identificado',
        marca: 'Todas',
        ativo: true,
        ordem: 999,
        observacoes: 'Grupo de exceção para lançamentos sem classificação na planilha',
      })
      app.save(recSemG)
      grupoSemIdentificadoRec = recSemG
    } else {
      grupoSemIdentificadoRec.set('ativo', true)
      app.save(grupoSemIdentificadoRec)
    }

    // Mapa de remapeamento de IDs de grupo antigos/inválidos -> ID de grupo oficial
    const mapaRemapearGrupoId = new Map() // idAntigo -> idNovo
    for (let i = 0; i < todosGrupos.length; i++) {
      const g = todosGrupos[i]
      const ch = normalizarChave(g.getString('nome'))

      // Se for "Serviços/Consumo", remapeia para o ID do grupo "Consumo"
      if (ch === 'servicosconsumo') {
        mapaRemapearGrupoId.set(g.id, grupoConsumoRec.id)
        g.set('ativo', false)
        app.save(g)
        console.log(
          `[0164] Grupo "Serviços/Consumo" (${g.id}) inativado e apontado para "Consumo" (${grupoConsumoRec.id})`,
        )
        continue
      }

      // Se for "Despesas Diversas", remapeia para "Diversos"
      if (ch === 'despesasdiversas') {
        const gOfic = mapaGrupoOficialPorChave.get('diversos')
        if (gOfic) {
          mapaRemapearGrupoId.set(g.id, gOfic.id)
        }
        g.set('ativo', false)
        app.save(g)
        continue
      }

      // Se for "Taxas", remapeia para "Taxas e Tarifas"
      if (ch === 'taxas') {
        const gOfic = mapaGrupoOficialPorChave.get('taxasetarifas')
        if (gOfic) {
          mapaRemapearGrupoId.set(g.id, gOfic.id)
        }
        g.set('ativo', false)
        app.save(g)
        continue
      }

      // Se não for oficial nem "Sem Grupo Identificado", inativa
      if (!nomesOficiaisGruposSet.has(g.getString('nome')) && g.id !== grupoSemIdentificadoRec.id) {
        // Tenta achar equivalente no de-para
        const nomeDestino = DEPARA_GRUPOS[ch]
        if (nomeDestino) {
          const gOfic = mapaGrupoOficialPorChave.get(normalizarChave(nomeDestino))
          if (gOfic && gOfic.id !== g.id) {
            mapaRemapearGrupoId.set(g.id, gOfic.id)
          }
        }
        g.set('ativo', false)
        app.save(g)
        console.log(`[0164] Grupo inativado: ${g.getString('nome')} (${g.id})`)
      }
    }

    // =========================================================================
    // ETAPA 2: DESCRIÇÕES — PADRONIZAR OFICIAIS COM GRUPO_ID, INATIVAR NÃO-OFICIAIS
    // =========================================================================
    const descricoesCol = app.findCollectionByNameOrId('despesas_descricoes')
    const todasDescricoes = app.findRecordsByFilter('despesas_descricoes', '1 = 1', 'id', 3000, 0)

    const mapaDescricoesPorChave = new Map() // chaveNormalizada -> Record
    for (let i = 0; i < todasDescricoes.length; i++) {
      const d = todasDescricoes[i]
      const ch = normalizarChave(d.getString('descricao_padronizada'))
      if (!mapaDescricoesPorChave.has(ch)) {
        mapaDescricoesPorChave.set(ch, d)
      }
    }

    // Sincronizar todas as descrições oficiais da planilha
    const mapaDescOficialPorChave = new Map()
    const idsDescricoesOficiais = new Set()

    for (const item of CATALOGO_ITENS) {
      const nomeDescCap = capitalizarTitulo(item.desc)
      const chDesc = normalizarChave(nomeDescCap)
      const nomeGrupoCap = capitalizarTitulo(item.grupo)
      const chGrupo = normalizarChave(nomeGrupoCap)
      const grupoRec = mapaGrupoOficialPorChave.get(chGrupo) || grupoConsumoRec

      let dRec = mapaDescricoesPorChave.get(chDesc)
      if (!dRec) {
        dRec = new Record(descricoesCol, {
          descricao_padronizada: nomeDescCap,
          grupo_id: grupoRec.id,
          grupos_nomes: [nomeGrupoCap],
          marcas: ['Cacau Show', 'Pingo Doce', 'Under Down', 'Havaianas'],
          lojas_codigos: [
            'L1',
            'L2',
            'L3',
            'L4',
            'L5',
            'L6',
            'L7',
            'L8',
            'L9',
            'L10',
            'L11',
            'CANAIS',
          ],
          codigos_originais: item.cod && item.cod !== 'xxxx' ? item.cod : '',
          variacoes_encontradas: item.desc,
          ativo: true,
          observacoes: 'Catálogo oficial de descrições',
        })
        app.save(dRec)
        mapaDescricoesPorChave.set(chDesc, dRec)
        console.log(`[0164] Descrição oficial criada: ${nomeDescCap} (Grupo: ${nomeGrupoCap})`)
      } else {
        // Atualiza campos obrigatórios da descrição oficial
        dRec.set('descricao_padronizada', nomeDescCap)
        dRec.set('grupo_id', grupoRec.id)
        dRec.set('grupos_nomes', [nomeGrupoCap])
        dRec.set('marcas', ['Cacau Show', 'Pingo Doce', 'Under Down', 'Havaianas'])
        dRec.set('lojas_codigos', [
          'L1',
          'L2',
          'L3',
          'L4',
          'L5',
          'L6',
          'L7',
          'L8',
          'L9',
          'L10',
          'L11',
          'CANAIS',
        ])
        dRec.set('ativo', true)
        dRec.set('observacoes', 'Catálogo oficial de descrições')
        if (item.cod && item.cod !== 'xxxx') {
          dRec.set('codigos_originais', item.cod)
        }
        app.save(dRec)
      }

      idsDescricoesOficiais.add(dRec.id)
      mapaDescOficialPorChave.set(chDesc, dRec)
    }

    // Inativar qualquer descrição que NÃO seja oficial da planilha
    const mapaRemapearDescId = new Map() // idAntiga -> idOficial
    for (let i = 0; i < todasDescricoes.length; i++) {
      const d = todasDescricoes[i]
      if (idsDescricoesOficiais.has(d.id)) {
        continue
      }

      // Tenta achar match para a descrição antiga
      const nomeAntigo = d.getString('descricao_padronizada')
      const chAntiga = normalizarChave(nomeAntigo)

      let oficialMatch = mapaDescOficialPorChave.get(chAntiga)
      if (!oficialMatch) {
        // Match aproximado
        for (const [chOfic, dOfic] of mapaDescOficialPorChave.entries()) {
          if (
            chOfic === chAntiga ||
            chOfic.startsWith(chAntiga) ||
            chAntiga.startsWith(chOfic) ||
            (chAntiga.includes('13') && chOfic.includes('13salario')) ||
            (chAntiga.includes('salario') && chOfic.includes('salariosfixos')) ||
            (chAntiga.includes('aluguel') && chOfic.includes('aluguelfixo')) ||
            (chAntiga.includes('agua') && chOfic.includes('aguaservicodeabastecimento'))
          ) {
            oficialMatch = dOfic
            break
          }
        }
      }

      if (oficialMatch) {
        mapaRemapearDescId.set(d.id, oficialMatch.id)
      }

      d.set('ativo', false)
      app.save(d)
      console.log(
        `[0164] Descrição não-oficial inativada: ${nomeAntigo} (${d.id}) -> match: ${oficialMatch ? oficialMatch.getString('descricao_padronizada') : 'nenhum'}`,
      )
    }

    // =========================================================================
    // ETAPA 3: FORNECEDORES — CONSOLIDAR OFICIAIS, UNIFICAR DUPLICADOS, INATIVAR LIXO
    // =========================================================================
    const fornecedoresCol = app.findCollectionByNameOrId('despesas_fornecedores')
    const todosFornecedores = app.findRecordsByFilter(
      'despesas_fornecedores',
      '1 = 1',
      'id',
      3000,
      0,
    )

    // Agrupa fornecedores oficiais da planilha por nome normalizado
    const mapaFornecOficialPlanilha = new Map() // chNorm -> { nomeCap, marcas: Set, variacoes: Set }
    for (const fItem of CATALOGO_FORNECEDORES) {
      const nomeCap = capitalizarTitulo(fItem.nome)
      const chNorm = normalizarChave(nomeCap)
      if (!mapaFornecOficialPlanilha.has(chNorm)) {
        mapaFornecOficialPlanilha.set(chNorm, {
          nomeCap,
          marcas: new Set(),
          variacoes: new Set(),
        })
      }
      const entry = mapaFornecOficialPlanilha.get(chNorm)
      entry.marcas.add(fItem.grupo)
      entry.variacoes.add(fItem.nome)
    }

    // Mapa de fornecedores existentes no banco: chaveNorm -> lista de records
    const mapaFornecedoresExistentesPorChave = new Map()
    for (let i = 0; i < todosFornecedores.length; i++) {
      const f = todosFornecedores[i]
      const ch = normalizarChave(f.getString('nome_padronizado'))
      if (!mapaFornecedoresExistentesPorChave.has(ch)) {
        mapaFornecedoresExistentesPorChave.set(ch, [])
      }
      mapaFornecedoresExistentesPorChave.get(ch).push(f)
    }

    const mapaFornecOficialFinalPorChave = new Map() // chNorm -> Record definitivo
    const idsFornecedoresOficiais = new Set()
    const mapaRemapearFornId = new Map() // idAntigoOuDuplicado -> idOficialDefinitivo

    // Para cada fornecedor oficial da planilha: garantir UMA entidade única oficial e ativa
    for (const [chNorm, entry] of mapaFornecOficialPlanilha.entries()) {
      const existentes = mapaFornecedoresExistentesPorChave.get(chNorm) || []
      let fornPrincipal = null

      if (existentes.length === 0) {
        // Não existe: cria novo oficial
        fornPrincipal = new Record(fornecedoresCol, {
          nome_padronizado: entry.nomeCap,
          cnpj: '',
          contato: '',
          marcas: Array.from(entry.marcas),
          lojas_codigos: [],
          variacoes_encontradas: Array.from(entry.variacoes).join('; '),
          ativo: true,
          observacoes: 'Catálogo oficial de fornecedores por grupo de lojas',
        })
        app.save(fornPrincipal)
        console.log(`[0164] Fornecedor oficial criado: ${entry.nomeCap}`)
      } else {
        // Pega o oficial já existente (ou o primeiro da lista)
        fornPrincipal =
          existentes.find((f) => f.getString('observacoes').includes('oficial')) || existentes[0]

        // Mescla marcas
        let marcasAtuais = []
        try {
          const mRaw = fornPrincipal.get('marcas')
          if (Array.isArray(mRaw)) marcasAtuais = [...mRaw]
        } catch (_) {}
        const setMarcas = new Set(marcasAtuais)
        for (const m of entry.marcas) setMarcas.add(m)

        fornPrincipal.set('nome_padronizado', entry.nomeCap)
        fornPrincipal.set('marcas', Array.from(setMarcas))
        fornPrincipal.set('ativo', true)
        fornPrincipal.set('observacoes', 'Catálogo oficial de fornecedores por grupo de lojas')
        app.save(fornPrincipal)

        // Todos os duplicados apontam para o principal e ficam inativos
        for (const fDup of existentes) {
          if (fDup.id !== fornPrincipal.id) {
            mapaRemapearFornId.set(fDup.id, fornPrincipal.id)
            fDup.set('ativo', false)
            app.save(fDup)
            console.log(
              `[0164] Fornecedor duplicado inativado: ${fDup.getString('nome_padronizado')} (${fDup.id}) -> unificado em ${fornPrincipal.id}`,
            )
          }
        }
      }

      idsFornecedoresOficiais.add(fornPrincipal.id)
      mapaFornecOficialFinalPorChave.set(chNorm, fornPrincipal)
    }

    // Agora trata duplicados específicos conhecidos e lixo virado fornecedor
    // Ex: "Aluguel da Máquina de Cartão" cadastrado 3 vezes
    for (let i = 0; i < todosFornecedores.length; i++) {
      const f = todosFornecedores[i]
      if (idsFornecedoresOficiais.has(f.id)) continue

      const nomeForn = f.getString('nome_padronizado')
      const chForn = normalizarChave(nomeForn)

      // Se for fornecedor duplicado com mesmo nome normalizado de um oficial
      const oficialEq = mapaFornecOficialFinalPorChave.get(chForn)
      if (oficialEq) {
        mapaRemapearFornId.set(f.id, oficialEq.id)
        f.set('ativo', false)
        app.save(f)
        continue
      }

      // Se for duplicado de outro fornecedor (ex.: 3 cadastros de "Aluguel da Máquina de Cartão")
      const grupoMesmoNome = mapaFornecedoresExistentesPorChave.get(chForn) || []
      if (grupoMesmoNome.length > 1) {
        const primeiro = grupoMesmoNome[0]
        if (f.id !== primeiro.id) {
          mapaRemapearFornId.set(f.id, primeiro.id)
        }
      }

      // Todos os fornecedores fora da planilha oficial ficam inativos (ativo = false)
      f.set('ativo', false)
      app.save(f)
      console.log(`[0164] Fornecedor fora da planilha inativado: ${nomeForn} (${f.id})`)
    }

    // =========================================================================
    // ETAPA 4: REMAPEAMENTO ATÔMICO DE despesas_lancamentos E despesas_parcelas
    // (SEM NUNCA TOCAR EM VALORES, DATAS, LOJAS OU CLASSIFICAÇÃO)
    // =========================================================================
    console.log('[0164] Iniciando remapeamento idempotente de despesas_lancamentos...')
    let lancsRemapeados = 0

    const lancamentos = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)

    for (let i = 0; i < lancamentos.length; i++) {
      const lanc = lancamentos[i]
      let alterou = false

      const gIdAtual = lanc.getString('grupo_id')
      const dIdAtual = lanc.getString('descricao_id')
      const fIdAtual = lanc.getString('fornecedor_id')

      // 4.1 Remapeamento de grupo_id
      if (gIdAtual && mapaRemapearGrupoId.has(gIdAtual)) {
        lanc.set('grupo_id', mapaRemapearGrupoId.get(gIdAtual))
        alterou = true
      }

      // 4.2 Remapeamento de fornecedor_id
      if (fIdAtual && mapaRemapearFornId.has(fIdAtual)) {
        lanc.set('fornecedor_id', mapaRemapearFornId.get(fIdAtual))
        alterou = true
      }

      // 4.3 Remapeamento de descricao_id
      if (dIdAtual && mapaRemapearDescId.has(dIdAtual)) {
        const novaDescId = mapaRemapearDescId.get(dIdAtual)
        lanc.set('descricao_id', novaDescId)
        // Ajusta grupo_id para o grupo padrão da descrição oficial
        try {
          const descOficRec = app.findRecordById('despesas_descricoes', novaDescId)
          const gIdOfic = descOficRec.getString('grupo_id')
          if (gIdOfic && lanc.getString('grupo_id') !== gIdOfic) {
            lanc.set('grupo_id', gIdOfic)
          }
        } catch (_) {}
        alterou = true
      } else if (!dIdAtual) {
        // Lançamento com descricao_id vazio: tenta casar com o catálogo oficial
        const textoDesc = lanc.getString('fornecedor_nome') || lanc.getString('observacao') || ''
        const chTexto = normalizarChave(textoDesc)
        if (chTexto) {
          let descOfic = mapaDescOficialPorChave.get(chTexto)
          if (!descOfic) {
            for (const [k, d] of mapaDescOficialPorChave.entries()) {
              if (k === chTexto || k.startsWith(chTexto) || chTexto.startsWith(k)) {
                descOfic = d
                break
              }
            }
          }
          if (descOfic) {
            lanc.set('descricao_id', descOfic.id)
            const gIdOfic = descOfic.getString('grupo_id')
            if (gIdOfic && !lanc.getString('grupo_id')) {
              lanc.set('grupo_id', gIdOfic)
            }
            alterou = true
          }
        }
      } else {
        // Já tem descricao_id: garantir que o grupo_id bate com a descrição
        try {
          const descRec = app.findRecordById('despesas_descricoes', dIdAtual)
          const gIdPadrao = descRec.getString('grupo_id')
          if (gIdPadrao && lanc.getString('grupo_id') !== gIdPadrao) {
            lanc.set('grupo_id', gIdPadrao)
            alterou = true
          }
        } catch (_) {}
      }

      // Se ainda não tiver grupo_id, destina para "Sem Grupo Identificado"
      if (!lanc.getString('grupo_id') && grupoSemIdentificadoRec) {
        lanc.set('grupo_id', grupoSemIdentificadoRec.id)
        alterou = true
      }

      if (alterou) {
        app.save(lanc)
        lancsRemapeados++
      }
    }
    console.log(
      `[0164] Remapeamento concluído: ${lancsRemapeados} lançamentos atualizados com sucesso.`,
    )

    // Remapear fornecedor_id também nas despesas_parcelas
    try {
      const parcelas = app.findRecordsByFilter('despesas_parcelas', '1 = 1', 'id', 20000, 0)
      let parcRemap = 0
      for (let i = 0; i < parcelas.length; i++) {
        const p = parcelas[i]
        const fId = p.getString('fornecedor_id')
        if (fId && mapaRemapearFornId.has(fId)) {
          p.set('fornecedor_id', mapaRemapearFornId.get(fId))
          app.save(p)
          parcRemap++
        }
      }
      console.log(`[0164] Parcelas atualizadas com fornecedor oficial: ${parcRemap}`)
    } catch (eParc) {
      console.log('[0164] Aviso ao atualizar parcelas:', eParc)
    }

    // =========================================================================
    // ETAPA 5: EXCLUIR DE VEZ (DELETE) SOMENTE ENTIDADES SEM NENHUM LANÇAMENTO
    // (NUNCA EXCLUIR ENTIDADE COM LANÇAMENTO AMARRADO)
    // =========================================================================
    console.log('[0164] Iniciando limpeza de entidades órfãs (zero referências)...')

    // 5.1 Coletar IDs em uso pelos lançamentos e parcelas
    const gruposEmUso = new Set()
    const descricoesEmUso = new Set()
    const fornecedoresEmUso = new Set()

    const lancsFinais = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)
    for (let i = 0; i < lancsFinais.length; i++) {
      const l = lancsFinais[i]
      const g = l.getString('grupo_id')
      const d = l.getString('descricao_id')
      const f = l.getString('fornecedor_id')
      if (g) gruposEmUso.add(g)
      if (d) descricoesEmUso.add(d)
      if (f) fornecedoresEmUso.add(f)
    }

    try {
      const parcelasFinais = app.findRecordsByFilter('despesas_parcelas', '1 = 1', 'id', 20000, 0)
      for (let i = 0; i < parcelasFinais.length; i++) {
        const f = parcelasFinais[i].getString('fornecedor_id')
        if (f) fornecedoresEmUso.add(f)
      }
    } catch (_) {}

    // Também protege entidades oficiais da planilha mesmo se temporariamente sem lançamentos
    for (const g of mapaGrupoOficialPorChave.values()) gruposEmUso.add(g.id)
    if (grupoSemIdentificadoRec) gruposEmUso.add(grupoSemIdentificadoRec.id)
    for (const idD of idsDescricoesOficiais) descricoesEmUso.add(idD)
    for (const idF of idsFornecedoresOficiais) fornecedoresEmUso.add(idF)

    // 5.2 Excluir grupos inativos sem lançamentos
    let gruposExcluidos = 0
    const todosGruposFim = app.findRecordsByFilter('despesas_grupos', '1 = 1', 'id', 500, 0)
    for (let i = 0; i < todosGruposFim.length; i++) {
      const g = todosGruposFim[i]
      if (!g.getBool('ativo') && !gruposEmUso.has(g.id)) {
        try {
          app.delete(g)
          gruposExcluidos++
        } catch (eDelG) {
          console.log(`[0164] Não foi possível excluir grupo órfão ${g.id}:`, eDelG)
        }
      }
    }

    // 5.3 Excluir descrições inativas sem lançamentos
    let descricoesExcluidas = 0
    const todasDescFim = app.findRecordsByFilter('despesas_descricoes', '1 = 1', 'id', 3000, 0)
    for (let i = 0; i < todasDescFim.length; i++) {
      const d = todasDescFim[i]
      if (!d.getBool('ativo') && !descricoesEmUso.has(d.id)) {
        try {
          app.delete(d)
          descricoesExcluidas++
        } catch (eDelD) {
          console.log(`[0164] Não foi possível excluir descrição órfã ${d.id}:`, eDelD)
        }
      }
    }

    // 5.4 Excluir fornecedores inativos sem lançamentos
    let fornecedoresExcluidos = 0
    const todosFornFim = app.findRecordsByFilter('despesas_fornecedores', '1 = 1', 'id', 3000, 0)
    for (let i = 0; i < todosFornFim.length; i++) {
      const f = todosFornFim[i]
      if (!f.getBool('ativo') && !fornecedoresEmUso.has(f.id)) {
        try {
          app.delete(f)
          fornecedoresExcluidos++
        } catch (eDelF) {
          console.log(`[0164] Não foi possível excluir fornecedor órfão ${f.id}:`, eDelF)
        }
      }
    }

    console.log(
      `[0164] Limpeza de órfãos concluída: grupos excluídos=${gruposExcluidos}, descrições excluídas=${descricoesExcluidas}, fornecedores excluídos=${fornecedoresExcluidos}`,
    )

    // =========================================================================
    // ETAPA 6: VERIFICAÇÃO OBRIGATÓRIA CENTAVO A CENTAVO (ANTES VS DEPOIS)
    // =========================================================================
    const totaisDepois = {}
    let somaGeralDepois = 0
    let totalLancsDepois = 0

    const lancsPos = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)
    totalLancsDepois = lancsPos.length

    for (let i = 0; i < lancsPos.length; i++) {
      const l = lancsPos[i]
      const lojaId = l.getString('loja_id')
      const comp =
        l.getString('competencia') ||
        l.getInt('ano') + '-' + String(l.getInt('mes')).padStart(2, '0')
      const val = l.getFloat('valor')
      const chave = lojaId + '||' + comp
      totaisDepois[chave] = (totaisDepois[chave] || 0) + val
      somaGeralDepois += val
    }

    let divergencias = 0
    const todasChaves = new Set([...Object.keys(totaisAntes), ...Object.keys(totaisDepois)])
    for (const ch of todasChaves) {
      const vA = totaisAntes[ch] || 0
      const vD = totaisDepois[ch] || 0
      const diff = Math.abs(vA - vD)
      if (diff > 0.009) {
        console.log(
          `[0164] ERRO CRÍTICO: Divergência na chave ${ch}: antes=${vA.toFixed(2)}, depois=${vD.toFixed(2)} (dif=${diff.toFixed(2)})`,
        )
        divergencias++
      }
    }

    if (totalLancsAntes !== totalLancsDepois) {
      throw new Error(
        `[0164] Quantidade de lançamentos divergente! Antes=${totalLancsAntes}, Depois=${totalLancsDepois}`,
      )
    }

    if (divergencias > 0 || Math.abs(somaGeralAntes - somaGeralDepois) > 0.009) {
      throw new Error(
        `[0164] CONFERÊNCIA CENTAVO A CENTAVO FALHOU! ${divergencias} divergências. Soma antes=${somaGeralAntes.toFixed(2)}, soma depois=${somaGeralDepois.toFixed(2)}`,
      )
    }

    console.log(
      `[0164] CONFERÊNCIA CENTAVO A CENTAVO 100% APROVADA: ${totalLancsDepois} lançamentos, Total geral = R$ ${somaGeralDepois.toFixed(2)} idêntico ao valor original.`,
    )
  },
  (app) => {
    // Migração de consolidação idempotente: down migration noop
  },
)
