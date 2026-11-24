migrate(
  (app) => {
    const settings = app.settings()
    if (!settings.rateLimits) {
      settings.rateLimits = { enabled: true, rules: [], excludedIPs: [] }
    }
    settings.rateLimits.enabled = true

    const regras = (settings.rateLimits.rules || []).slice()

    const temRegraComLabel = (prefixo) => regras.some((r) => r && String(r.label || '') === prefixo)

    // REGRA ESPECÍFICA PARA COLEÇÕES ponto_* (labels de ação do rate limiter do
    // PocketBase): o alvo é a LABEL da regra, não a coleção — cada coleção
    // ponto_* ganha regras generosas para UPDATE, que é a ação do autosave
    // (e CREATE, que dispara na criação da grade).
    const acoes = ['update', 'create', 'list', 'view', 'auth']
    for (const acao of acoes) {
      for (const colecao of ['ponto_lancamentos_diarios', 'ponto_folhas']) {
        const label = `${colecao}:${acao}`
        if (temRegraComLabel(label)) continue
        regras.push({ label: label, audience: 'users', duration: 1, maxRequests: 200 })
      }
    }

    settings.rateLimits.rules = regras
    app.save(settings)
  },
  (app) => {
    const settings = app.settings()
    if (settings.rateLimits && Array.isArray(settings.rateLimits.rules)) {
      settings.rateLimits.rules = settings.rateLimits.rules.filter(
        (r) => !/^ponto_(lancamentos_diarios|folhas):/.test(String(r && r.label)),
      )
      app.save(settings)
    }
  },
)
