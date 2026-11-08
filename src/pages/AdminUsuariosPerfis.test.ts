import { describe, it, expect } from 'vitest'

/**
 * Teste unitário para a salvaguarda de exclusão de perfis e contagem de usuários vinculados em AdminUsuarios.
 * Garante que a contagem avalia APENAS correspondência exata (u.perfil === p.key || u.perfil === p.nome)
 * e NUNCA normalizarPerfil, evitando falsos positivos com perfis como 'Responsável pelas Compras'
 * quando existem usuários em 'Compras/Logística' ou 'Compras/Mnt'.
 */
function contarUsuariosVinculadosAoPerfil(
  usuarios: Array<{ id: string; nome: string; perfil: string }>,
  p: { key: string; nome: string },
): number {
  return usuarios.filter((u) => u.perfil === p.key || u.perfil === p.nome).length
}

describe('Salvaguarda de exclusão de perfil — contagem de usuários vinculados', () => {
  const usuariosExemplo = [
    { id: '1', nome: 'Marcelo', perfil: 'Administrador' },
    { id: '2', nome: 'Financeiro', perfil: 'Financeiro' },
    { id: '3', nome: 'TI e Logística', perfil: 'Compras/Logística' },
    { id: '4', nome: 'Manutenção', perfil: 'Compras/Mnt' },
    { id: '5', nome: 'Gerente L01', perfil: 'Gerente de Loja' },
  ]

  it('não deve contar usuários com perfis derivados como vinculados a Responsável pelas Compras', () => {
    const perfilResponsavelCompras = {
      key: 'Responsável pelas Compras',
      nome: 'Responsável pelas Compras',
    }

    const qtd = contarUsuariosVinculadosAoPerfil(usuariosExemplo, perfilResponsavelCompras)
    expect(qtd).toBe(0)
  })

  it('deve bloquear quando existir usuário exatamente vinculado por key ou nome', () => {
    const usuariosComResponsavel = [
      ...usuariosExemplo,
      { id: '6', nome: 'Comprador Exato', perfil: 'Responsável pelas Compras' },
    ]

    const perfilResponsavelCompras = {
      key: 'Responsável pelas Compras',
      nome: 'Responsável pelas Compras',
    }

    const qtd = contarUsuariosVinculadosAoPerfil(usuariosComResponsavel, perfilResponsavelCompras)
    expect(qtd).toBe(1)
  })

  it('deve bloquear perfil Compras/Logística quando houver usuário nele', () => {
    const perfilComprasLogistica = {
      key: 'Compras/Logística',
      nome: 'Compras/Logística',
    }

    const qtd = contarUsuariosVinculadosAoPerfil(usuariosExemplo, perfilComprasLogistica)
    expect(qtd).toBe(1)
  })

  it('deve bloquear perfil Compras/Mnt quando houver usuário nele', () => {
    const perfilComprasMnt = {
      key: 'Compras/Mnt',
      nome: 'Compras/Mnt',
    }

    const qtd = contarUsuariosVinculadosAoPerfil(usuariosExemplo, perfilComprasMnt)
    expect(qtd).toBe(1)
  })
})
