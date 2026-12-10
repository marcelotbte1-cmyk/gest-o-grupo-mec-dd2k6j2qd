/// <reference path="../pb_data/types.d.ts" />
// 0332: FOLHA DE PONTO só existe para colaborador de loja com cargo de perfil
// 'funcionario' ou 'confeiteira' e situação 'Ativo'.
// Exclui folhas existentes (e seus ponto_lancamentos_diarios) de:
//  (a) colaborador com cargo_confianca = true;
//  (b) colaborador com cargo cujo cargos.perfil_politica_chave NÃO seja
//      funcionario/confeiteira (gerente, supervisores, áreas, escritório);
//  (c) colaborador com situacao != 'Ativo' (inativo não pertence mais ao grupo,
//      mesmo com rescisão no meio do ciclo — caso Larissa, folha w8hych0hcm64ddb).
// Idempotente: em rodadas seguintes não sobra nada a excluir. Down recria apenas
// a folha da Larissa "vazia" se ela ainda existir como registro órfão — não faz
// nada quando as folhas já foram removidas (estrutura do banco não muda).
migrate(
  (app) => {
    const PERFIS_COM_FOLHA = { funcionario: true, confeiteira: true }

    // Mapa de cargos -> elegível para folha
    const cargoElegivel = {}
    const cargos = app.findRecordsByFilter('cargos', '1=1', '', 500, 0)
    for (let i = 0; i < cargos.length; i++) {
      const c = cargos[i]
      const perfil = String(c.getString('perfil_politica_chave') || '').trim()
      if (PERFIS_COM_FOLHA[perfil]) {
        cargoElegivel[c.id] = true
      }
    }

    // Mapa de colaboradores inelegíveis
    const colabInelegivel = {}
    const colabs = app.findRecordsByFilter('colaboradores', '1=1', '', 5000, 0)
    for (let i = 0; i < colabs.length; i++) {
      const colab = colabs[i]
      const situacao = String(colab.getString('situacao') || '').trim()
      const cargoId = String(colab.getString('cargo_id') || '').trim()
      const confianca = colab.getBool('cargo_confianca') === true
      const semCargoElegivel = !cargoId || cargoElegivel[cargoId] !== true
      if (confianca || semCargoElegivel || situacao !== 'Ativo') {
        colabInelegivel[colab.id] = true
      }
    }

    let folhasExcluidas = 0
    let lancamentosExcluidos = 0
    const folhas = app.findRecordsByFilter('ponto_folhas', '1=1', '', 20000, 0)
    for (let i = 0; i < folhas.length; i++) {
      const folha = folhas[i]
      const colabId = String(folha.getString('colaborador_id') || '').trim()
      if (!colabId || !colabInelegivel[colabId]) continue

      // 1. Lançamentos diários da folha
      const lans = app.findRecordsByFilter(
        'ponto_lancamentos_diarios',
        `folha_id = '${folha.id}'`,
        '',
        200,
        0,
      )
      for (let j = 0; j < lans.length; j++) {
        app.delete(lans[j])
        lancamentosExcluidos++
      }

      // 2. A própria folha
      app.delete(folha)
      folhasExcluidas++
    }

    console.log(
      `[0332] folhas de ponto excluidas: ${folhasExcluidas} | lancamentos excluidos: ${lancamentosExcluidos}`,
    )
  },
  (app) => {
    // Down: nada a restaurar — folhas de cargo de confiança, perfis sem folha e
    // inativos não devem voltar. Idempotente: nova rodada não encontra nada.
  },
)
