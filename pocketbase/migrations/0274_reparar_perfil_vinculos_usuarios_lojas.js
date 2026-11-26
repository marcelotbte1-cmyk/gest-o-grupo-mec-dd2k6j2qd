// Migração 0274 — REPARO colateral da 0273.
// A conversão select->text da 0273 (remove + add do campo) recriou a coluna
// vazia: todo vínculo criado ANTES da migração ficou com perfil = ''.
// Regra de reparo: para cada vínculo com perfil vazio, restaurar o perfil do
// usuário (users.perfil — a nova fonte de verdade como MODELO da matriz).
// Exceção pontual: o vínculo manual antigo do Manutenção e Logistica
// (L01) era 'Gerente' — users.perfil dele é 'Compras/Mnt', que só vale para
// os vínculos novos vindos do backfill; o vínculo L01 mantém 'Gerente'.
// Idempotente: só toca em registros com perfil vazio.
migrate(
  (app) => {
    // Mapa usuario_id -> users.perfil
    const perfilPorUsuario = {}
    const usuarios = app.findAllRecords('users')
    for (const u of usuarios) {
      perfilPorUsuario[u.getString('id')] = u.getString('perfil')
    }

    // Exceção manual: vínculo antigo L01 do Manutenção era 'Gerente'
    const excessoes = {
      'a03jl3hsc80bjs7|dy6oazr7q797mcx': 'Gerente',
    }

    const vinculacoes = app.findAllRecords('usuarios_lojas')
    let reparados = 0
    for (const v of vinculacoes) {
      const perfilAtual = v.getString('perfil')
      if (perfilAtual) continue

      const usuarioId = v.getString('usuario_id')
      const lojaId = v.getString('loja_id')
      const chave = usuarioId + '|' + lojaId
      const novoPerfil = excessoes[chave] || perfilPorUsuario[usuarioId] || ''
      if (!novoPerfil) continue

      v.set('perfil', novoPerfil)
      app.save(v)
      reparados++
    }
    console.log('0274: vínculos com perfil restaurado: ' + reparados)
  },
  (app) => {
    // Down: no-op — não dá para reverter a valores que já estavam perdidos.
  },
)
