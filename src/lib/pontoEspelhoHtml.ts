import type { PontoFolha, PontoLancamentoDiario } from '@/types'
import { formatarDataDDMMAA } from '@/lib/formatters'
import { minutosParaHora } from '@/lib/pontoCalculos'

/**
 * Gera um documento HTML completo e auto-contido do Espelho de Ponto Assinado
 * em conformidade com a Portaria 671/2021 do MTP (assinatura eletrônica simples).
 * Este HTML é ideal tanto para visualização/impressão (A4) quanto para inclusão no ZIP da contabilidade.
 */
export function gerarHtmlEspelhoPontoAssinado(
  folha: PontoFolha,
  lancamentos: PontoLancamentoDiario[],
): string {
  const colab = folha.expand?.colaborador_id
  const loja = folha.expand?.loja_atuante_id
  const isLojaShopping = loja?.local_tipo === 'Loja de Shopping'

  const linhasTabela = lancamentos
    .map((l) => {
      const saldoDia = l.saldo_dia_minutos || 0
      const ehAfastado = l.tipo_dia === 'afastado'
      // Feriado não trabalhado: dia sem trabalho que não conta como nada —
      // prevista 00:00, sem trabalhado, sem saldo e sem horas no espelho.
      const ehFeriadoNaoTrab = l.tipo_dia === 'feriado_nao_trabalhado'
      const ehSemHoras =
        l.eh_folga || ehAfastado || ehFeriadoNaoTrab || l.tipo_dia === 'falta_justificada'
      const saldoFormatado = ehSemHoras ? '-' : minutosParaHora(saldoDia, true)
      const horasTrab = ehSemHoras ? '-' : minutosParaHora(l.horas_trabalhadas_minutos)
      const prev = ehSemHoras ? '-' : minutosParaHora(l.jornada_prevista_minutos)

      const textoEntrada = ehAfastado
        ? 'AFASTADO'
        : ehFeriadoNaoTrab
          ? 'FERIADO'
          : l.eh_folga
            ? 'FOLGA'
            : l.entrada || '--:--'
      const textoSaida = ehAfastado
        ? 'AFASTADO'
        : ehFeriadoNaoTrab
          ? 'FERIADO'
          : l.eh_folga
            ? 'FOLGA'
            : l.saida || '--:--'

      const bancoTipoLabel =
        l.banco_tipo === 'feriado' ? (isLojaShopping ? 'Feriado' : 'Dom/Fer') : 'Normal'

      return `
      <tr style="${l.eh_folga || ehAfastado || ehFeriadoNaoTrab ? 'background-color: #f8fafc;' : ''}">
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center; font-family: monospace;">${formatarDataDDMMAA(l.data)}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: bold;">${l.dia_semana}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center;">${textoEntrada}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center;">${ehAfastado ? '--:--' : l.intervalo1_saida || '--:--'}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center;">${ehAfastado ? '--:--' : l.intervalo1_retorno || '--:--'}</td>
        ${
          folha.tipo_jornada === '8h'
            ? `
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center;">${ehAfastado ? '--:--' : l.intervalo2_saida || '--:--'}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center;">${ehAfastado ? '--:--' : l.intervalo2_retorno || '--:--'}</td>
        `
            : ''
        }
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center;">${textoSaida}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: right; font-family: monospace;">${horasTrab}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: right; font-family: monospace;">${prev}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: right; font-family: monospace; font-weight: bold;">${saldoFormatado}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; text-align: center; font-size: 10px;">${bancoTipoLabel}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; font-size: 10px;">${l.nome_feriado ? '★ ' + l.nome_feriado + ' ' : ''}${ehAfastado ? l.justificativa || 'Afastamento' : l.justificativa || ''}</td>
      </tr>
    `
    })
    .join('\n')

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Espelho de Folha de Ponto - ${colab?.nome_completo || 'Colaborador'} - ${folha.titulo}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11px;
      color: #0f172a;
      line-height: 1.35;
      margin: 0;
      padding: 12px;
      background: #ffffff;
    }
    .header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .title {
      font-size: 15px;
      font-weight: bold;
      text-transform: uppercase;
      margin: 0 0 4px 0;
    }
    .meta-box {
      background-color: #f8fafc;
      border: 1px solid #cbd5e1;
      padding: 8px 10px;
      margin-bottom: 12px;
      font-size: 10.5px;
    }
    .meta-grid {
      display: table;
      width: 100%;
    }
    .meta-row {
      display: table-row;
    }
    .meta-cell {
      display: table-cell;
      padding: 2px 8px 2px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    th {
      background-color: #f1f5f9;
      border: 1px solid #94a3b8;
      padding: 5px 6px;
      font-size: 10px;
      text-align: center;
      font-weight: bold;
      color: #1e293b;
    }
    .resumo {
      margin-bottom: 16px;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      background-color: #fdfdfd;
      font-size: 11px;
    }
    .signatures-block {
      page-break-inside: avoid;
      margin-top: 18px;
      border-top: 2px solid #334155;
      padding-top: 12px;
    }
    .signature-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
    }
    .signature-col {
      display: table-cell;
      width: 50%;
      vertical-align: top;
      padding-right: 12px;
    }
    .signature-col:last-child {
      padding-right: 0;
      padding-left: 12px;
    }
    .attest-box {
      border: 1px solid #cbd5e1;
      background: #fafafa;
      padding: 8px;
      margin-bottom: 8px;
      font-size: 10px;
      font-style: italic;
      line-height: 1.3;
    }
    .sign-data {
      border: 1px solid #94a3b8;
      background: #f8fafc;
      padding: 6px 8px;
      font-size: 9.5px;
      line-height: 1.4;
    }
    .sign-data strong {
      color: #047857;
    }
    .footer-note {
      margin-top: 14px;
      font-size: 9px;
      color: #64748b;
      text-align: center;
      border-top: 1px dashed #cbd5e1;
      padding-top: 6px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div style="float: right; text-align: right; font-size: 10px; color: #475569;">
      <strong>GRUPO MEC</strong><br>
      Espelho de Ponto • Portaria MTP 671/2021
    </div>
    <h1 class="title">${folha.titulo || 'Folha de Ponto Individual'}</h1>
    <div style="font-size: 11px; color: #334155;">
      Ciclo: 26 a 25 • Competência: ${folha.competencia_mes.toString().padStart(2, '0')}/${folha.competencia_ano}
    </div>
  </div>

  <div class="meta-box">
    <div class="meta-grid">
      <div class="meta-row">
        <div class="meta-cell"><strong>Colaborador:</strong> ${colab?.nome_completo || '---'}</div>
        <div class="meta-cell"><strong>CPF:</strong> ${colab?.cpf || '---'}</div>
        <div class="meta-cell"><strong>Cargo:</strong> ${colab?.expand?.cargo_id?.nome || '---'}</div>
      </div>
      <div class="meta-row">
        <div class="meta-cell"><strong>Loja Atuante:</strong> ${loja?.codigo || ''} - ${loja?.nome || '---'}</div>
        <div class="meta-cell"><strong>Carga Horária:</strong> ${folha.tipo_jornada === '8h' ? '8h diárias / 44h semanais' : '6h diárias / 36h semanais'}</div>
        <div class="meta-cell"><strong>Status:</strong> ${folha.status}</div>
      </div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 72px;">Data</th>
        <th style="width: 38px;">Sem</th>
        <th style="width: 50px;">Entrada</th>
        <th style="width: 50px;">1º Int S</th>
        <th style="width: 50px;">1º Int R</th>
        ${folha.tipo_jornada === '8h' ? '<th style="width: 50px;">2º Int S</th><th style="width: 50px;">2º Int R</th>' : ''}
        <th style="width: 50px;">Saída</th>
        <th style="width: 50px;">Trab.</th>
        <th style="width: 48px;">Prev.</th>
        <th style="width: 54px;">Saldo</th>
        <th style="width: 48px;">Banco</th>
        <th>Observações / Justificativas</th>
      </tr>
    </thead>
    <tbody>
      ${linhasTabela}
    </tbody>
  </table>

  <div class="resumo">
    <strong>Resumo do Ciclo e Banco de Horas:</strong>
    Total Trabalhado: <strong>${minutosParaHora(folha.total_horas_trabalhadas_minutos || 0)}</strong> |
    Saldo Normal Acumulado: <strong>${minutosParaHora(folha.saldo_normal_minutos || 0, true)}</strong> |
    ${isLojaShopping ? 'Saldo Feriados (100%)' : 'Saldo Domingos/Feriados (100%)'}: <strong>${minutosParaHora(folha.saldo_feriado_minutos || 0, true)}</strong>
    <!-- FASE 2 (v0.0.979): na 5x2 só feriado gera 100% também em loja de rua; o rótulo "Domingos/Feriados" é o nome do banco (banco_tipo 'feriado'), não a regra do dia -->
  </div>

  ${
    folha.status === 'Fechada' ||
    folha.status === 'Aguardando assinaturas' ||
    Boolean(folha.dados_fechamento) ||
    Boolean(folha.fechado_em)
      ? `
  <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 10px 12px; margin-bottom: 12px; font-size: 11px; color: #1e293b; line-height: 1.5;">
    <div style="font-weight: bold; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 6px; display: flex; justify-content: space-between;">
      <span>Destinação dos Saldos — Fechamento</span>
      <span style="font-weight: normal; font-size: 10px; color: #475569;">
        Data: <strong>${
          folha.dados_fechamento?.fechado_em || folha.fechado_em
            ? new Date(folha.dados_fechamento?.fechado_em || folha.fechado_em || '').toLocaleString(
                'pt-BR',
              )
            : '---'
        }</strong> • Decidido por: <strong>${
          folha.dados_fechamento?.fechado_por_nome ||
          folha.expand?.fechado_por_id?.name ||
          folha.expand?.conferido_por_id?.name ||
          'RH / Administrador'
        }</strong>
      </span>
    </div>

    <div>
      <strong>Saldo Normal:</strong> Final de <strong>${minutosParaHora(
        folha.dados_fechamento?.saldo_final_normal_minutos !== undefined
          ? folha.dados_fechamento.saldo_final_normal_minutos
          : folha.saldo_normal_minutos || 0,
        true,
      )}</strong> — Destino: ${(() => {
        const rep =
          folha.saldo_repassado_normal_minutos ??
          folha.dados_fechamento?.repassado_normal_minutos ??
          0
        const pag =
          folha.saldo_pago_normal_minutos ?? folha.dados_fechamento?.pago_normal_minutos ?? 0
        const dec = folha.dados_fechamento?.decisao_normal
        const p: string[] = []
        if (rep > 0) p.push(`repassado ${minutosParaHora(rep)}`)
        if (pag > 0) p.push(`pago ${minutosParaHora(pag)}`)
        // Saldo negativo pago = DESCONTADO do salário pela contabilidade
        // (decisão 'descontar' — o valor não carrega para a folha seguinte).
        if (pag < 0) p.push(`descontado ${minutosParaHora(-pag)}`)
        if (dec === 'zerar' || (rep === 0 && pag === 0)) p.push('descartado (saldo zerado)')
        return p.join(' / ') || 'sem destinação registrada'
      })()}
    </div>

    <div>
      <strong>${isLojaShopping ? 'Saldo Feriados (100%):' : 'Saldo Domingos e Feriados:'}</strong> Final de <strong>${minutosParaHora(
        folha.dados_fechamento?.saldo_final_feriado_minutos !== undefined
          ? folha.dados_fechamento.saldo_final_feriado_minutos
          : folha.saldo_feriado_minutos || 0,
        true,
      )}</strong> — Destino: ${(() => {
        const rep =
          folha.saldo_repassado_feriado_minutos ??
          folha.dados_fechamento?.repassado_feriado_minutos ??
          0
        const pag =
          folha.saldo_pago_feriado_minutos ?? folha.dados_fechamento?.pago_feriado_minutos ?? 0
        const dec = folha.dados_fechamento?.decisao_feriado
        const p: string[] = []
        if (rep > 0) p.push(`repassado ${minutosParaHora(rep)}`)
        if (pag > 0) p.push(`pago ${minutosParaHora(pag)}`)
        if (pag < 0) p.push(`descontado ${minutosParaHora(-pag)}`)
        if (dec === 'zerar' || (rep === 0 && pag === 0)) p.push('descartado (saldo zerado)')
        return p.join(' / ') || 'sem destinação registrada'
      })()}
    </div>

    ${
      folha.dados_fechamento?.observacoes || folha.observacoes
        ? `<div style="margin-top: 4px; padding-top: 4px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #475569;">
            <strong>Justificativa / Observações:</strong> ${folha.dados_fechamento?.observacoes || folha.observacoes}
           </div>`
        : ''
    }
  </div>`
      : ''
  }

  <div class="signatures-block">
    <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; margin-bottom: 8px;">
      Termos de Declaração, Atestados e Registro de Assinatura Eletrônica Simples
    </div>

    <div class="signature-grid">
      <!-- Coluna Funcionário -->
      <div class="signature-col">
        <div style="font-weight: bold; font-size: 10.5px; margin-bottom: 4px;">1. Funcionário</div>
        <div class="attest-box">
          "Atesto que as informações registradas nesta folha de ponto, foram preenchidas por mim, sendo de minha inteira responsabilidade. Declaro estar ciente da destinação dos saldos descrita acima."
        </div>
        <div class="sign-data">
          ${
            folha.assinatura_funcionario_cpf
              ? `
              <strong>ASSINADO ELETRONICAMENTE</strong><br>
              Nome: ${folha.assinatura_funcionario_nome || colab?.nome_completo}<br>
              CPF: ${folha.assinatura_funcionario_cpf}<br>
              Data/Hora: ${folha.assinatura_funcionario_em ? new Date(folha.assinatura_funcionario_em).toLocaleString('pt-BR') : '---'}<br>
              Endereço IP: ${folha.assinatura_funcionario_ip || 'Auditado'}<br>
              Validação: Portaria MTP nº 671/2021
            `
              : `
              <div style="margin-top: 18px; border-top: 1px solid #64748b; padding-top: 4px; text-align: center;">
                ${colab?.nome_completo || 'Assinatura do Funcionário'}<br>
                CPF: ${colab?.cpf || '---'} • Data: ____/____/________
              </div>
            `
          }
        </div>
      </div>

      <!-- Coluna Gerente -->
      <div class="signature-col">
        <div style="font-weight: bold; font-size: 10.5px; margin-bottom: 4px;">2. Gerência / Responsável da Loja</div>
        <div class="attest-box">
          "Atesto que as informações registradas nesta folha de ponto, assim como o cálculo das horas foram conferidas por mim. Declaro estar ciente da destinação dos saldos descrita acima."
        </div>
        <div class="sign-data">
          ${
            folha.assinatura_gerente_cpf
              ? `
              <strong>ASSINADO ELETRONICAMENTE</strong><br>
              Nome: ${folha.assinatura_gerente_nome || 'Gerente Responsável'}<br>
              CPF: ${folha.assinatura_gerente_cpf}<br>
              Data/Hora: ${folha.assinatura_gerente_em ? new Date(folha.assinatura_gerente_em).toLocaleString('pt-BR') : '---'}<br>
              Endereço IP: ${folha.assinatura_gerente_ip || 'Auditado'}<br>
              Validação: Portaria MTP nº 671/2021
            `
              : `
              <div style="margin-top: 18px; border-top: 1px solid #64748b; padding-top: 4px; text-align: center;">
                ${folha.expand?.conferido_por_id?.name || 'Gerência / Responsável'}<br>
                Loja: ${loja?.codigo || '---'} • Data: ____/____/________
              </div>
            `
          }
        </div>
      </div>
    </div>
  </div>

  <div class="footer-note">
    Documento gerado eletronicamente pelo Sistema de Gestão do Grupo MeC. Registro de auditoria imutável gravado no banco de dados corporativo conforme legislação trabalhista em vigor.
  </div>
</body>
</html>`
}
