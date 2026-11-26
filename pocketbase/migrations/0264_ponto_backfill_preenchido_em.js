/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0264 — BACKFILL preenchido_em (estampa do prazo D+1) na folha de ponto.
 *
 * Problema real: o hook ponto_bloqueio.js tentava estampar preenchido_em com
 * e.record.set() dentro do onRecordUpdate, mas o set não persistia nesta JSVM —
 * NENHUM lançamento da base tinha a estampa (prova: consulta em
 * ponto_lancamentos_diarios com preenchido_em != '' retorna zero linhas).
 * Consequência: o prazo D+1 nunca vencia e dias de semanas atrás continuavam
 * editáveis pelo funcionário (caso Larissa Moreira Gonçalves, L02, folha
 * xgpasli8x3c276r — dias 17/18/19/11 gravados em 24/11 e 26/27/30/10 gravados
 * em 25/11, todos além do prazo).
 *
 * O que faz (idempotente: rodar de novo não muda nada; em banco vazio é no-op):
 * estampa preenchido_em = updated (data/hora do último save REAL do registro —
 * única referência honesta de quando foi preenchido) em todo lançamento de
 * folha em status 'Em preenchimento' que TEM BATIDA (algum dos 6 campos) e está
 * SEM estampa. Com a estampa, o prazo D+1 volta a valer de imediato e os dias
 * já vencidos ficam trancados. Nunca usa created (é antigo — trancaria a folha
 * inteira com data falsa). Folhas Fechadas/Conferidas/Arquivadas NUNCA são
 * tocadas (nenhum risco de trancar ciclo já encerrado).
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava campos — gravação sempre
 * campo a campo com set('campo', valor), padrão das 0255/0261/0263; e
 * $app.save(rec) direto (sem runTransaction — não existe na JSVM).
 */
migrate(
  (app) => {
    const STATUS_ALVO = 'Em preenchimento'

    const CAMPOS_BATIDA = [
      'entrada',
      'saida',
      'intervalo1_saida',
      'intervalo1_retorno',
      'intervalo2_saida',
      'intervalo2_retorno',
    ]

    const temBatida = (rec) => {
      for (let i = 0; i < CAMPOS_BATIDA.length; i++) {
        if (String(rec.getString(CAMPOS_BATIDA[i]) || '').trim() !== '') return true
      }
      return false
    }

    let folhasVarridas = 0
    let estampados = 0

    // 1. Folhas em preenchimento (único status tocado)
    let folhas = []
    try {
      folhas = app.findRecordsByFilter(
        'ponto_folhas',
        `status = "${STATUS_ALVO}"`,
        '-updated',
        500,
        0,
      )
    } catch (erroFolhas) {
      console.warn('0264: falha ao buscar folhas em preenchimento', erroFolhas)
      return
    }

    for (let f = 0; f < folhas.length; f++) {
      const folha = folhas[f]
      folhasVarridas++

      // Paginação: percorre TODOS os lançamentos da folha (200 por página),
      // parando quando a página vem vazia — sem limite rígido de 200.
      let pagina = 0
      for (;;) {
        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            `folha_id = "${folha.id}" && preenchido_em = ""`,
            '-updated',
            200,
            pagina * 200,
          )
        } catch (erroLanc) {
          console.warn('0264: falha ao buscar lançamentos da folha ' + folha.id, erroLanc)
          break
        }
        if (!lancs.length) break

        for (let l = 0; l < lancs.length; l++) {
          const lanc = lancs[l]
          if (!temBatida(lanc)) continue
          const updatedTxt = String(lanc.getString('updated') || '').trim()
          if (!updatedTxt) continue
          try {
            lanc.set('preenchido_em', updatedTxt)
            app.save(lanc)
            estampados++
          } catch (erroSave) {
            console.warn('0264: falha ao estampar lançamento ' + lanc.id + ' (segue)', erroSave)
          }
        }
        pagina++
      }
    }

    console.log(
      `0264: backfill preenchido_em concluído — folhas=${folhasVarridas}, estampados=${estampados}`,
    )
  },
  (app) => {
    // Revert: remove APENAS estampas idênticas ao updated do registro (as
    // criadas por esta migração). Estampas de preenchimento real ficam.
    try {
      const folhas = app.findRecordsByFilter(
        'ponto_folhas',
        `status = "Em preenchimento"`,
        '',
        500,
        0,
      )
      for (let f = 0; f < folhas.length; f++) {
        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            `folha_id = "${folhas[f].id}" && preenchido_em != ""`,
            '',
            200,
            0,
          )
        } catch (_) {
          continue
        }
        for (let l = 0; l < lancs.length; l++) {
          const lanc = lancs[l]
          const estampa = String(lanc.getString('preenchido_em') || '').trim()
          const updated = String(lanc.getString('updated') || '').trim()
          if (estampa && updated && estampa === updated) {
            try {
              lanc.set('preenchido_em', '')
              app.save(lanc)
            } catch (_) {}
          }
        }
      }
    } catch (erroRevert) {
      console.warn('0264: revert falhou (sem efeito em dados de preenchimento real)', erroRevert)
    }
  },
)
