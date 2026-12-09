// 0330 — FORNECEDOR_BASE: banco único de fornecedores L06+L11.
// A 0303 clonou a base L06 → L11, criando duplicatas de nome entre lojas.
// Agora a base vira BANCO ÚNICO (compartilhado entre as lojas): funde duplicatas
// (preserva a linha mais antiga, reatribui os lançamentos referenciados), torna
// loja_atuante_id OPCIONAL (passa a ser só a origem do cadastro), troca o índice
// único composto (loja_atuante_id, nome) por índice único só por nome e alinha as
// regras de API ao padrão 0230 (vínculo ativo em usuarios_lojas — NUNCA
// @request.auth.loja_id, users não tem loja_id). Idempotente: no-op em banco vazio.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('fornecedor_base')

    // 1. Fundir duplicatas de nome (mesmo nome em lojas diferentes): preserva a
    //    linha mais antiga (created) e reatribui lançamentos antes de apagar.
    const todos = app.findRecordsByFilter(col.id, '', '-created', 1000, 0)
    const porNome = {}
    const duplicadas = []

    for (let i = 0; i < todos.length; i++) {
      const r = todos[i]
      const nome = String(r.getString('nome') || '')
        .trim()
        .toLowerCase()
      if (!nome) continue
      if (porNome[nome]) {
        duplicadas.push(r)
      } else {
        porNome[nome] = r
      }
    }

    const colecoesVinculadas = ['pix_fornecedor', 'fornecedores_lancamentos']

    for (let d = 0; d < duplicadas.length; d++) {
      const dup = duplicadas[d]
      const nome = String(dup.getString('nome') || '')
        .trim()
        .toLowerCase()
      const preservado = porNome[nome]
      if (!preservado) continue

      let reatribuidos = 0
      for (let c = 0; c < colecoesVinculadas.length; c++) {
        let vinculos = []
        try {
          vinculos = app.findRecordsByFilter(
            colecoesVinculadas[c],
            'fornecedor_id = {:dup}',
            'created',
            500,
            0,
            { dup: dup.id },
          )
        } catch (eCol) {
          vinculos = []
        }
        for (let v = 0; v < vinculos.length; v++) {
          vinculos[v].set('fornecedor_id', preservado.id)
          app.save(vinculos[v])
          reatribuidos++
        }
      }

      app.delete(dup)
      console.log(
        '[0330] fornecedor_base: fundida duplicata "' +
          dup.getString('nome') +
          '" (' +
          dup.id +
          ') em ' +
          preservado.id +
          ', lancamentos reatribuidos=' +
          reatribuidos,
      )
    }

    // 2. loja_atuante_id vira OPCIONAL (só origem do cadastro) e regras de API
    //    sem vínculo de loja na base (banco compartilhado).
    col.fields.getByName('loja_atuante_id').required = false
    col.listRule = regraBancoUnico()
    col.viewRule = regraBancoUnico()
    col.createRule = regraBancoUnico()
    col.updateRule = regraBancoUnico()
    col.deleteRule = regraBancoUnico()

    // 3. Índice único só por nome (remove o composto loja_atuante_id, nome).
    const novosIndices = []
    const indices = col.indexes || []
    for (let i = 0; i < indices.length; i++) {
      if (String(indices[i]).indexOf('idx_forn_loja_nome') === -1) {
        novosIndices.push(indices[i])
      }
    }
    novosIndices.push('CREATE UNIQUE INDEX `idx_forn_nome` ON `fornecedor_base` (`nome`)')
    col.indexes = novosIndices

    app.save(col)
    console.log(
      '[0330] fornecedor_base: loja_atuante_id opcional, indice unico por nome, regras API usuarios_lojas',
    )
  },
  (app) => {
    // down: restaura índice composto, loja_atuante_id obrigatório e regras por loja.
    const col = app.findCollectionByNameOrId('fornecedor_base')
    col.fields.getByName('loja_atuante_id').required = true

    const regra = regraBancoUnico() + ' && loja_atuante_id ?= @request.auth.loja_id'
    col.listRule = regra
    col.viewRule = regra
    col.createRule = regra
    col.updateRule = regra
    col.deleteRule = regra

    const semUnicoNome = []
    const indices = col.indexes || []
    for (let i = 0; i < indices.length; i++) {
      if (String(indices[i]).indexOf('idx_forn_nome') === -1) {
        semUnicoNome.push(indices[i])
      }
    }
    semUnicoNome.push(
      'CREATE UNIQUE INDEX `idx_forn_loja_nome` ON `fornecedor_base` (`loja_atuante_id`, `nome`)',
    )
    col.indexes = semUnicoNome
    app.save(col)
  },
)

function regraBancoUnico() {
  return (
    "@request.auth.id != '' && (" +
    "@request.auth.perfil = 'Administrador' || " +
    "@request.auth.perfil = 'Financeiro' || " +
    "@request.auth.perfil = 'Auxiliar financeiro' || " +
    "@request.auth.perfil = 'Auxiliar Financeiro' || " +
    '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
    '@collection.usuarios_lojas.ativo ?= true' +
    ')'
  )
}
