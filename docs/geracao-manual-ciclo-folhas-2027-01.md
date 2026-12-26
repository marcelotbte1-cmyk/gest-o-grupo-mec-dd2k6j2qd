# Geração manual das folhas de ponto — ciclo 26/12/2026 → 25/01/2027

**Contexto.** O job agendado (`pocketbase/hooks/ponto_geracao_ciclo.js`, cron `ponto_gerar_folhas_ciclo_diario`)
só dispara no dia 26 ou no próximo dia útil. Como 26/12/2026 caiu em sábado, o disparo automático
aconteceria só em 28/12. Estas instruções permitem criar as folhas **agora**, via geração manual.

## Como acionar

### Opção 1 — pela tela do app (recomendado)

1. Abrir **/rh/folhas-ponto** como RH/Administrador.
2. Selecionar a competência **01/2027**.
3. Clicar em **"Gerar folhas do ciclo"**.

O front (`src/services/ponto.ts`, `gerarFolhasCiclo`) já chama o endpoint com
`origem: 'manual_rh'` e tem fallback client-side caso o endpoint falhe.

### Opção 2 — cURL com token de superusuário

A URL do backend e o token de superusuário aparecem no painel **Skip Cloud** (dentro do editor).
Nunca versionar o token aqui — passe por variável de shell:

```bash
export PB_URL="https://<url-do-backend>.goskip.app"   # copiar do painel Skip Cloud
export PB_TOKEN="<token de superusuário>"             # copiar do painel Skip Cloud

curl -X POST "$PB_URL/backend/v1/ponto/gerar-ciclo" \
  -H "Authorization: $PB_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"competencia_ano": 2027, "competencia_mes": 1, "origem": "manual_rh"}'
```

Resposta esperada (200):

```json
{
  "success": true,
  "competencia_ano": 2027,
  "competencia_mes": 1,
  "total_criadas": <N>,
  "total_puladas": <N>,
  "resumo_por_loja": { "<Loja>": { "criadas": <N>, "puladas": <N> } }
}
```

O endpoint é **idempotente**: colaboradores que já têm folha no ciclo são pulados (`total_puladas`),
inclusive repasses de fechamento. Pode ser reexecutado sem duplicar.

### Opção 3 — aguardar o cron

O cron dispara sozinho em **28/12/2026 (segunda-feira)**, criando as mesmas folhas, sem ação manual.

## O que o endpoint faz

- Colaboradores elegíveis: **ativos, com loja atuante, sem cargo de confiança**, cargos com folha
  (funcionario/confeiteira). Gerentes/lideranças do Controle de Folgas ficam de fora.
- Cria a folha do ciclo 26/12/2026 → 25/01/2027 com lançamentos diários e
  **saldo do Banco de Horas carregado da folha anterior** (regra permanente do usuário).
- Registra auditoria (`auditoria`, entidade `ponto_folhas`) e notificação para o RH
  (`notificacoes`, perfis Administrador/RH) com o resumo por loja.
- Férias programadas entram como `tipo_dia 'ferias'`, sem falta e sem movimentar saldo.

## Verificação no banco (depois de acionar)

No painel Skip Cloud → **Coleções**, ou via API:

1. `ponto_folhas` filtrando `competencia_ano = 2027 && competencia_mes = 1` — deve existir uma
   folha por colaborador elegível, com `data_inicio = 2026-12-26` e `data_fim = 2027-01-25`.
2. Lançamentos diários (`ponto_lancamentos_diarios` ou equivalente, ver `schema.json`) apontando
   para as folhas novas — um por dia do ciclo.
3. `saldo_inicial`/banco de horas da folha nova = saldo final da folha anterior
   (competência 12/2026) do mesmo colaborador.
4. Log do endpoint: painel Skip Cloud → **Logs** → stream `requests`, rota
   `POST /backend/v1/ponto/gerar-ciclo` com status 200.
