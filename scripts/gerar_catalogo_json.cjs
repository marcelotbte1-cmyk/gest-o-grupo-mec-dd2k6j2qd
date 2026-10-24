const fs = require('fs')
const path = require('path')

// Conectivos em minúsculas exceto se for a primeira palavra
const CONECTIVOS = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'para', 'com'])
const SIGLAS = new Set([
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
])

function capitalizarPalavra(palavra, idx) {
  if (!palavra) return ''
  const lower = palavra.toLowerCase()
  if (idx > 0 && CONECTIVOS.has(lower)) return lower
  if (/^[0-9]+$/.test(palavra)) return palavra
  if (palavra.includes('.') && palavra.length <= 5) return palavra.toUpperCase()
  if (SIGLAS.has(lower)) return lower.toUpperCase()

  if (lower.includes('-')) {
    return lower
      .split('-')
      .map((sub, sIdx) => {
        if ((idx > 0 || sIdx > 0) && CONECTIVOS.has(sub)) return sub
        if (SIGLAS.has(sub)) return sub.toUpperCase()
        return sub.charAt(0).toUpperCase() + sub.slice(1)
      })
      .join('-')
  }

  if (lower.includes('/')) {
    return lower
      .split('/')
      .map((sub, sIdx) => {
        if ((idx > 0 || sIdx > 0) && CONECTIVOS.has(sub)) return sub
        if (SIGLAS.has(sub)) return sub.toUpperCase()
        return sub.charAt(0).toUpperCase() + sub.slice(1)
      })
      .join('/')
  }

  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

function capitalizarTitulo(texto) {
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

// Dados brutos das tabelas das planilhas:
// 1. Grupo de Despesas
const GRUPOS_DESPESAS_RAW = [
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Água (serviço de abastecimento)' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Água (consumo de loja e clientes)' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Energia elétrica' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Telefone Loja (fixo/celular)' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Pacote internet' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade sistema PDV' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Sistema de Finanças / F360' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade OMS - Omnichannel' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Contador' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Gás de cozinha' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Seguros' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade VIDI' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade SEED Digital' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade Vitrine Retail' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Faxineira - Limpeza Vitrine' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material de limpeza' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material de apoio' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Embalagens' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material descartável/Embalagens' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Gráfica/Adesivos/Vitrine' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material de escritório' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Bobina ECF/Talão Nota Fiscal' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Dedetização' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Correio/Cartório' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Despesas Jurídicas' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Ar Condicionado' },
  { cod: '100', grupo: 'Serviços/Consumo', desc: 'Outros (Consumo)' },
  { cod: '200', grupo: 'Despesas financeiras', desc: 'Juros sobre Empréstimos Bancários' },
  { cod: '200', grupo: 'Despesas financeiras', desc: 'Hipoteca, seguro fiança etc' },
  { cod: '200', grupo: 'Despesas financeiras', desc: 'Taxa sobre antecipação de recebiveis' },
  { cod: '200', grupo: 'Despesas financeiras', desc: 'Juros e multas sobre atraso de boletos' },
  { cod: '200', grupo: 'Despesas financeiras', desc: 'Outros (Despesas Financeiras)' },
  { cod: '300', grupo: 'Divulgação', desc: 'Aromatização da loja' },
  { cod: '300', grupo: 'Divulgação', desc: 'Rateio de publicidade Cacau Show' },
  { cod: '300', grupo: 'Divulgação', desc: 'Banner digital + Rádio (sonorização de loja)' },
  { cod: '300', grupo: 'Divulgação', desc: 'Mercadoria para degustação' },
  { cod: '300', grupo: 'Divulgação', desc: 'Brindes, sorteios e semelhantes' },
  { cod: '300', grupo: 'Divulgação', desc: 'Rádio - Gomus (Sonorização)' },
  { cod: '300', grupo: 'Divulgação', desc: 'Embalagem OMNI' },
  { cod: '300', grupo: 'Divulgação', desc: 'ECAD' },
  { cod: '300', grupo: 'Divulgação', desc: 'Divulgação midias digitais' },
  { cod: '300', grupo: 'Divulgação', desc: 'Divulgação de Influencer' },
  { cod: '300', grupo: 'Divulgação', desc: 'Material de divulgação IBAC' },
  { cod: '300', grupo: 'Divulgação', desc: 'Precificadores' },
  { cod: '300', grupo: 'Divulgação', desc: 'Material de comunicação interna' },
  { cod: '300', grupo: 'Divulgação', desc: 'Coqueteis' },
  { cod: '300', grupo: 'Divulgação', desc: 'Publicidade/Mkt' },
  { cod: '400', grupo: 'Funcionários', desc: 'Salários fixos' },
  { cod: '400', grupo: 'Funcionários', desc: 'Horas extras' },
  { cod: '400', grupo: 'Funcionários', desc: 'Salários temporários' },
  { cod: '400', grupo: 'Funcionários', desc: 'Cesta Basica (alelo)' },
  { cod: '400', grupo: 'Funcionários', desc: 'Alimentação' },
  { cod: '400', grupo: 'Funcionários', desc: 'Vale Transporte' },
  { cod: '400', grupo: 'Funcionários', desc: 'Ajuda de custo combustível' },
  { cod: '400', grupo: 'Funcionários', desc: 'Férias' },
  { cod: '400', grupo: 'Funcionários', desc: '13º Salário' },
  { cod: '400', grupo: 'Funcionários', desc: 'Prêmios e Comissões' },
  { cod: '400', grupo: 'Funcionários', desc: 'Bonificação Motivacional' },
  { cod: '400', grupo: 'Funcionários', desc: 'FGTS' },
  { cod: '400', grupo: 'Funcionários', desc: 'INSS funcionários' },
  { cod: '400', grupo: 'Funcionários', desc: 'Assistência médica/odontológica' },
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
  { cod: '500', grupo: 'Impostos', desc: 'Diferença de alíquota do ICMS' },
  { cod: '500', grupo: 'Impostos', desc: 'DARF' },
  { cod: '500', grupo: 'Impostos', desc: 'Imposto sobre venda (LUCRO PRES / REAL)' },
  { cod: '500', grupo: 'Impostos', desc: 'COFINS' },
  { cod: '500', grupo: 'Impostos', desc: 'PIS' },
  { cod: '500', grupo: 'Impostos', desc: 'IRRPJ (DARF)' },
  { cod: '500', grupo: 'Impostos', desc: 'CSLL' },
  { cod: '501', grupo: 'Impostos', desc: 'ISS' },
  { cod: '500', grupo: 'Impostos', desc: 'Outros (Impostos)' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Aluguel fixo Loja' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Aluguel percentual' },
  { cod: '600', grupo: 'Custo de ocupação', desc: '13° Aluguel' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Condomínio' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Fundo de promoção' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Aluguel Estoque Extra' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Aluguel Ponto Extra' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'IPTU' },
  { cod: '600', grupo: 'Custo de ocupação', desc: 'Fundo de Reserva' },
  { cod: '700', grupo: 'Manutenção', desc: 'Alvenaria, pintura, hidráulica' },
  { cod: '700', grupo: 'Manutenção', desc: 'Elétrica' },
  { cod: '700', grupo: 'Manutenção', desc: 'Móveis' },
  { cod: '700', grupo: 'Manutenção', desc: 'Informatica' },
  { cod: '700', grupo: 'Manutenção', desc: 'Ar Condicionado' },
  { cod: '700', grupo: 'Manutenção', desc: 'Costureira/Lavanderia' },
  { cod: '700', grupo: 'Manutenção', desc: 'Chaveiro' },
  { cod: '700', grupo: 'Manutenção', desc: 'Outros (Manutenção)' },
  { cod: '800', grupo: 'Diversos', desc: 'Outros (Diversos)' },
  { cod: '900', grupo: 'Perdas', desc: 'Perdas de mercadorias em geral' },
  { cod: '900', grupo: 'Perdas', desc: 'Notas Falsas' },
  { cod: '900', grupo: 'Perdas', desc: 'Outros (Perdas)' },
  { cod: '900', grupo: 'Perdas', desc: 'Ajuste de Inventário' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxas de cartão' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxa de Royalties de Café/Fondue' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Aluguel da máquina de cartão' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Aluguel da máquina de café' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Associação Comercial - ACIT' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Tarifas Municipais/Estaduais' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxas bancárias' },
  { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Outros (Taxas e Tarifas)' },
  { cod: '1100', grupo: 'Transportes', desc: 'Combustível veículo da Loja' },
  { cod: '1100', grupo: 'Transportes', desc: 'Manutenção Veiculo da Loja' },
  { cod: '1100', grupo: 'Transportes', desc: 'Estacionamento' },
  { cod: '1100', grupo: 'Transportes', desc: 'Entrega de pedidos (motoboy, carro, van)' },
  { cod: '1100', grupo: 'Transportes', desc: 'Fretes' },
  { cod: '1100', grupo: 'Transportes', desc: 'Deslocamentos Compras, Conveções e Treinamentos' },
  { cod: '1400', grupo: 'Materiais não vendáveis', desc: 'Embalagens Nobel Pack' },
  { cod: '1400', grupo: 'Materiais não vendáveis', desc: 'Embalagens de Outros Fornecedores' },
  { cod: '1400', grupo: 'Materiais não vendáveis', desc: 'Mat apoio à venda (IBAC)' },
  {
    cod: '1400',
    grupo: 'Materiais não vendáveis',
    desc: 'Mat apoio a venda (outros fornecedores)',
  },
  { cod: '1400', grupo: 'Materiais não vendáveis', desc: 'Outros (Materiais não vendáveis)' },
  { cod: '1500', grupo: 'Imobilizados', desc: 'Aquisição equipamentos Loja' },
  { cod: '1600', grupo: 'Taxas e-commerce', desc: 'Taxa iFood (Comissão+Transação)' },
  { cod: '1600', grupo: 'Taxas e-commerce', desc: 'Taxa iFood (Mensalidade)' },
  { cod: '1600', grupo: 'Taxas e-commerce', desc: 'Taxa e-commerce Cacau Show' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Aquamix e Mat apoio café' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Embalagens Nobel Pack' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Mat Descartáveis' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Fitas e laços' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Taxa de cartões (PLANILHA)' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Taxa de mídia de produtos (LVL)' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Alelo - Renda Variavel' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Alelo - Cesta Show' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Taxas Cartão - Planilha' },
  { cod: 'xxxx', grupo: 'Despesas OFF', desc: 'Outros' },
  { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Consorcio' },
  { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Cartão de Crédito' },
  { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Retiradas / Investimentos' },
  { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Plano de Saúde' },
]

// 2. Fornecedores
const FORNECEDORES_RAW = [
  { nome: 'Ibac', grupo: 'Cacau Show' },
  { nome: 'Ibac-Gelatos e Sobremesas', grupo: 'Cacau Show' },
  { nome: 'Ibac- Páscoa', grupo: 'Cacau Show' },
  { nome: 'Ibac - Natal', grupo: 'Cacau Show' },
  { nome: 'Coca Cola', grupo: 'Pingo Doce' },
  { nome: 'Mercados insumos diversos', grupo: 'Cacau Show' },
  { nome: 'Congelatto Cacau', grupo: 'Cacau Show' },
  { nome: 'Bridor Croissant', grupo: 'Cacau Show' },
  { nome: 'Xodó Pão de Queijo', grupo: 'Cacau Show' },
  { nome: 'Chocodoce', grupo: 'Cacau Show' },
  { nome: 'Casa Valduga', grupo: 'Cacau Show' },
  { nome: 'Br Spply', grupo: 'Cacau Show' },
  { nome: 'Nespresso', grupo: 'Cacau Show' },
  { nome: 'Monouso', grupo: 'Cacau Show' },
  { nome: 'Três Coarações', grupo: 'Cacau Show' },
  { nome: 'Oxford Canecas', grupo: 'Cacau Show' },
  { nome: 'Cesta de vime', grupo: 'Cacau Show' },
  { nome: 'Agua Cacau Show', grupo: 'Cacau Show' },
  { nome: 'Fondue frutas', grupo: 'Cacau Show' },
  { nome: 'Royalties Linha', grupo: 'Cacau Show' },
  { nome: 'Royalties Páscoa', grupo: 'Cacau Show' },
  { nome: 'Royalties Natal', grupo: 'Cacau Show' },
  { nome: 'Royaltires DR NCL', grupo: 'Cacau Show' },
  { nome: 'Royalties Café', grupo: 'Cacau Show' },
  { nome: 'AMC', grupo: 'Under Down' },
  { nome: 'Adidas', grupo: 'Under Down' },
  { nome: 'Royaties', grupo: 'Under Down' },
  { nome: 'Guess', grupo: 'Under Down' },
  { nome: 'Reserva (Arezzo)', grupo: 'Under Down' },
  { nome: 'Reserva- Perfumes (Ginga Brands)', grupo: 'Under Down' },
  { nome: 'Dress-To', grupo: 'Under Down' },
  { nome: 'Farm(Me Leva - Agk Densen)', grupo: 'Under Down' },
  { nome: 'Farm (Me Leva - PCF Imp)', grupo: 'Under Down' },
  { nome: 'Royalties Farm - Me Leva', grupo: 'Under Down' },
  { nome: 'Farm (Fábula)', grupo: 'Under Down' },
  { nome: 'Osklen (Terras de Avent)', grupo: 'Under Down' },
  { nome: 'Shoulder', grupo: 'Under Down' },
  { nome: 'Linda de Morrer', grupo: 'Under Down' },
  { nome: 'Cintos', grupo: 'Under Down' },
  { nome: 'Carteiras', grupo: 'Under Down' },
  { nome: 'Chaveiros EA Presentes', grupo: 'Under Down' },
  { nome: 'Bijouterias', grupo: 'Under Down' },
  { nome: 'Bonés', grupo: 'Under Down' },
  { nome: 'Agua Pingo Doce', grupo: 'Pingo Doce' },
  { nome: 'Bolos e Tortas (Mauro)', grupo: 'Pingo Doce' },
  { nome: 'Bolos de pote', grupo: 'Pingo Doce' },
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
  { nome: 'Dulce Gusto', grupo: 'Pingo Doce' },
  { nome: 'Laranja', grupo: 'Pingo Doce' },
  { nome: 'Rodrigo (Morangos)', grupo: 'Pingo Doce' },
  { nome: 'Jonas (Morangos)', grupo: 'Pingo Doce' },
  { nome: 'Salgados (Carla)', grupo: 'Pingo Doce' },
  { nome: 'Torta de frango (Teresinha)', grupo: 'Pingo Doce' },
  { nome: 'Bom Bocado', grupo: 'Pingo Doce' },
  { nome: 'Dorivale', grupo: 'Pingo Doce' },
  { nome: 'Mercado Livre', grupo: 'Pingo Doce' },
  { nome: 'Bala de Coco', grupo: 'Pingo Doce' },
  { nome: 'Trufa da Ana', grupo: 'Pingo Doce' },
]

// Normaliza e gera os catálogos
function normalizarCatalogo() {
  // 1. Grupos únicos
  const mapaGrupos = new Map() // nome -> { nome, codigos: Set }
  for (const item of GRUPOS_DESPESAS_RAW) {
    const nomeCap = capitalizarTitulo(item.grupo)
    if (!mapaGrupos.has(nomeCap)) {
      mapaGrupos.set(nomeCap, { nome: nomeCap, codigos: new Set() })
    }
    if (item.cod && item.cod !== 'xxxx') {
      mapaGrupos.get(nomeCap).codigos.add(item.cod)
    }
  }

  // 2. Descrições
  const descricoes = []
  for (const item of GRUPOS_DESPESAS_RAW) {
    const grupoNome = capitalizarTitulo(item.grupo)
    const descNome = capitalizarTitulo(item.desc)
    descricoes.push({
      grupo_nome: grupoNome,
      codigo_original: item.cod,
      descricao_padronizada: descNome,
      variacao_original: item.desc,
    })
  }

  // 3. Fornecedores (com deduplicação de múltiplos grupos de lojas, ex: Chocodoce)
  const mapaFornecedores = new Map() // nome_padronizado -> { nome_padronizado, marcas: Set }
  for (const item of FORNECEDORES_RAW) {
    const nomeCap = capitalizarTitulo(item.nome)
    if (!mapaFornecedores.has(nomeCap)) {
      mapaFornecedores.set(nomeCap, {
        nome_padronizado: nomeCap,
        marcas: new Set(),
        variacoes: new Set(),
      })
    }
    const entry = mapaFornecedores.get(nomeCap)
    entry.marcas.add(item.grupo)
    entry.variacoes.add(item.nome)
  }

  const fornecedores = []
  for (const entry of mapaFornecedores.values()) {
    fornecedores.push({
      nome_padronizado: entry.nome_padronizado,
      marcas: Array.from(entry.marcas),
      variacoes_encontradas: Array.from(entry.variacoes).join('; '),
    })
  }

  return {
    grupos: Array.from(mapaGrupos.values()).map((g) => ({
      nome: g.nome,
      codigos: Array.from(g.codigos),
    })),
    descricoes,
    fornecedores,
  }
}

const catalogo = normalizarCatalogo()
const outDir = path.join(__dirname, '..', 'src', 'assets')
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true })
}
fs.writeFileSync(
  path.join(outDir, 'catalogo_despesas_e_fornecedores.json'),
  JSON.stringify(catalogo, null, 2),
  'utf-8',
)
console.log(
  `Catálogo gerado: ${catalogo.grupos.length} grupos, ${catalogo.descricoes.length} descrições, ${catalogo.fornecedores.length} fornecedores únicos.`,
)
