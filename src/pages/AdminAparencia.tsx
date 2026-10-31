import React, { useState } from 'react'
import { useAparencia } from '@/contexts/AparenciaContext'
import { useCorCabecalho } from '@/contexts/CorCabecalhoContext'
import { CORES_PADRAO, type AparenciaConfig } from '@/services/aparencia'
import { useToast } from '@/hooks/use-toast'
import { RotateCcw, Save, Check, Eye, Info, Palette, AlertCircle, HelpCircle } from 'lucide-react'

// Sugestões rápidas de cores corporativas (paletas harmônicas para atalho)
const PALETAS_SUGERIDAS = [
  {
    nome: 'Original Sistema Grupo MeC (Padrão)',
    valores: { ...CORES_PADRAO },
  },
  {
    nome: 'Azul Corporativo Executivo',
    valores: {
      cor_fundo: '#f1f5f9',
      cor_primaria: '#1e3a8a',
      cor_sidebar_fundo: '#0f172a',
      cor_sidebar_texto: '#e2e8f0',
      cor_erro: '#dc2626',
    },
  },
  {
    nome: 'Grafite e Âmbar MeC',
    valores: {
      cor_fundo: '#fafaf9',
      cor_primaria: '#d97706',
      cor_sidebar_fundo: '#1c1917',
      cor_sidebar_texto: '#f5f5f4',
      cor_erro: '#ef4444',
    },
  },
  {
    nome: 'Verde Petróleo Floresta',
    valores: {
      cor_fundo: '#f0fdf4',
      cor_primaria: '#065f46',
      cor_sidebar_fundo: '#064e3b',
      cor_sidebar_texto: '#ecfdf5',
      cor_erro: '#e11d48',
    },
  },
]

interface CampoCorProps {
  id: keyof AparenciaConfig
  label: string
  descricao: string
  valor: string
  valorPadrao: string
  onChange: (valor: string) => void
}

const CampoCor: React.FC<CampoCorProps> = ({
  id,
  label,
  descricao,
  valor,
  valorPadrao,
  onChange,
}) => {
  const [hexInput, setHexInput] = useState(valor)

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.trim()
    if (!raw.startsWith('#') && raw.length > 0) {
      raw = '#' + raw
    }
    setHexInput(raw)
    if (/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(raw)) {
      onChange(raw)
    }
  }

  const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cor = e.target.value
    setHexInput(cor)
    onChange(cor)
  }

  // Sincroniza se o estado pai mudar (ex: ao restaurar padrão)
  React.useEffect(() => {
    setHexInput(valor)
  }, [valor])

  const modificado = valor.toLowerCase() !== valorPadrao.toLowerCase()

  return (
    <div className="border-b border-slate-200 py-3.5 last:border-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex-1 pr-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">{label}</span>
            {modificado && (
              <span className="text-[11px] text-amber-700 font-medium">(personalizada)</span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{descricao}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Seletor nativo de cor */}
          <div className="relative flex items-center">
            <input
              type="color"
              id={`color-${id}`}
              value={
                valor.startsWith('#') && (valor.length === 4 || valor.length === 7)
                  ? valor
                  : '#000000'
              }
              onChange={handleColorPickerChange}
              className="w-9 h-9 p-0.5 rounded cursor-pointer border border-slate-300 bg-white shadow-sm"
              title={`Clique para selecionar cor para: ${label}`}
            />
          </div>

          {/* Input de texto HEX */}
          <div className="flex items-center">
            <input
              type="text"
              value={hexInput}
              onChange={handleTextChange}
              maxLength={7}
              placeholder="#000000"
              className="w-24 font-mono text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-500"
            />
          </div>

          {/* Botão para voltar valor padrão deste campo individual */}
          {modificado && (
            <button
              type="button"
              onClick={() => {
                setHexInput(valorPadrao)
                onChange(valorPadrao)
              }}
              className="text-xs text-slate-500 hover:text-slate-800 underline px-1"
              title="Voltar ao valor padrão original"
            >
              Padrão
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export const AdminAparencia: React.FC = () => {
  const {
    config,
    coresPreview,
    isLoading,
    isSaving,
    hasChanges,
    atualizarCorPreview,
    descartarPreview,
    salvar,
    restaurarPadrao,
  } = useAparencia()

  const {
    corAtivaId,
    corAtiva,
    coresDisponiveis,
    definirCor,
    restaurarPadrao: restaurarCorCabecalhoPadrao,
  } = useCorCabecalho()
  const { toast } = useToast()
  const [salvandoLocal, setSalvandoLocal] = useState(false)

  const handleSalvar = async () => {
    try {
      setSalvandoLocal(true)
      await salvar()
      toast({
        title: 'Tema atualizado com sucesso',
        description:
          'As cores personalizadas foram salvas e aplicadas para todos os usuários do sistema.',
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar tema',
        description: err?.message || 'Não foi possível persistir a configuração de aparência.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLocal(false)
    }
  }

  const handleRestaurar = async () => {
    if (
      !window.confirm(
        'Deseja realmente restaurar as cores para os padrões originais do sistema Grupo MeC? Esta alteração valerá para todos os usuários.',
      )
    ) {
      return
    }

    try {
      setSalvandoLocal(true)
      await restaurarPadrao()
      toast({
        title: 'Padrão restaurado',
        description: 'As cores padrão do sistema foram restauradas com sucesso.',
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao restaurar padrão',
        description: err?.message || 'Ocorreu um erro ao restaurar os valores padrão.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLocal(false)
    }
  }

  const aplicarPaleta = (valores: {
    cor_fundo: string
    cor_primaria: string
    cor_sidebar_fundo: string
    cor_sidebar_texto: string
    cor_erro: string
  }) => {
    atualizarCorPreview('cor_fundo', valores.cor_fundo)
    atualizarCorPreview('cor_primaria', valores.cor_primaria)
    atualizarCorPreview('cor_sidebar_fundo', valores.cor_sidebar_fundo)
    atualizarCorPreview('cor_sidebar_texto', valores.cor_sidebar_texto)
    atualizarCorPreview('cor_erro', valores.cor_erro)
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Palette className="w-5 h-5 text-slate-700" />
            Aparência do Sistema
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Personalize as variáveis visuais do Grupo MeC. As alterações refletem imediatamente em
            tempo real na tela e são persistidas no servidor para todos os usuários do sistema.
          </p>
        </div>

        {/* Ações do Topo */}
        <div className="flex items-center gap-2">
          {hasChanges && (
            <button
              type="button"
              onClick={descartarPreview}
              disabled={isSaving || salvandoLocal}
              className="text-xs font-medium px-3 py-1.5 border border-slate-300 rounded bg-white text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              Descartar alterações
            </button>
          )}

          <button
            type="button"
            onClick={handleRestaurar}
            disabled={isSaving || salvandoLocal}
            className="text-xs font-medium px-3 py-1.5 border border-slate-300 rounded bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            title="Voltar aos valores padrões de fábrica"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            Restaurar padrão
          </button>

          <button
            type="button"
            onClick={handleSalvar}
            disabled={isSaving || salvandoLocal}
            className="text-xs font-semibold px-4 py-1.5 rounded text-white bg-slate-900 hover:bg-slate-800 flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving || salvandoLocal ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </div>

      {/* Alerta de Status / Informações de Auditoria */}
      <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            {hasChanges
              ? 'Você tem alterações não salvas. Elas já estão ativas na sua pré-visualização neste navegador.'
              : 'As cores exibidas estão salvas no banco de dados e sincronizadas para toda a equipe.'}
          </span>
        </div>
        {config.atualizado_por_nome && (
          <span className="text-[11px] text-slate-500 shrink-0 font-mono">
            Última alteração por: {config.atualizado_por_nome}
          </span>
        )}
      </div>

      {/* Seletor Global de Cor dos Títulos e Subtítulos de Seção */}
      <div className="bg-white border border-slate-200 rounded p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-amber-600" />
              Cor dos Títulos e Subtítulos de Seção (Controle Global)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define a cor de fundo dos cabeçalhos de cards, faixas de abas e filtros em todo o
              sistema, com contraste automático (laranja→preto; tons escuros→branco). Persistido no
              navegador.
            </p>
          </div>
          <div className="text-xs font-medium">
            Ativo agora:{' '}
            <strong className="text-slate-900">
              {corAtiva ? corAtiva.nome : 'Padrão original'}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2 pt-1">
          {coresDisponiveis.map((cor) => {
            const isAtiva = corAtivaId === cor.id
            return (
              <button
                key={cor.id}
                type="button"
                onClick={() => definirCor(cor.id)}
                className={`p-2.5 rounded-lg border text-left transition-all flex flex-col justify-between gap-2 ${
                  isAtiva ? 'ring-2 ring-slate-900 shadow-sm' : 'hover:border-slate-400'
                }`}
                style={{
                  backgroundColor: cor.corHex,
                  color: cor.textoHex,
                  borderColor: cor.bordaHex,
                }}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-[11px] font-bold truncate">{cor.nome}</span>
                  {isAtiva && <span className="text-[10px] font-mono font-bold">✓</span>}
                </div>
                <span className="text-[9px] opacity-80 block">Fonte {cor.textoCor}</span>
              </button>
            )
          })}

          <button
            type="button"
            onClick={restaurarCorCabecalhoPadrao}
            className={`p-2.5 rounded-lg border text-left transition-all flex flex-col justify-between gap-2 bg-slate-100 border-slate-300 text-slate-800 ${
              !corAtivaId ? 'ring-2 ring-slate-900 shadow-sm font-semibold' : 'hover:bg-slate-200'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[11px] font-bold">Padrão</span>
              {!corAtivaId && <span className="text-[10px] font-mono font-bold">✓</span>}
            </div>
            <span className="text-[9px] text-slate-500 block">Original</span>
          </button>
        </div>
      </div>

      {/* Paletas Predefinidas para Seleção Rápida */}
      <div className="bg-white border border-slate-200 rounded p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
          Paletas de Cores Prontas (Atalhos)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PALETAS_SUGERIDAS.map((p) => (
            <button
              key={p.nome}
              type="button"
              onClick={() => aplicarPaleta(p.valores)}
              className="text-left p-2.5 border border-slate-200 rounded hover:border-slate-400 hover:bg-slate-50 transition-colors text-xs flex flex-col gap-2"
            >
              <span className="font-semibold text-slate-800 text-[11px]">{p.nome}</span>
              <div className="flex items-center gap-1.5">
                <span
                  className="w-5 h-5 rounded border border-slate-300"
                  style={{ backgroundColor: p.valores.cor_fundo }}
                  title="Fundo"
                />
                <span
                  className="w-5 h-5 rounded border border-slate-300"
                  style={{ backgroundColor: p.valores.cor_primaria }}
                  title="Primária"
                />
                <span
                  className="w-5 h-5 rounded border border-slate-300"
                  style={{ backgroundColor: p.valores.cor_sidebar_fundo }}
                  title="Menu Lateral"
                />
                <span
                  className="w-5 h-5 rounded border border-slate-300"
                  style={{ backgroundColor: p.valores.cor_sidebar_texto }}
                  title="Texto Menu"
                />
                <span
                  className="w-5 h-5 rounded border border-slate-300"
                  style={{ backgroundColor: p.valores.cor_erro }}
                  title="Erros"
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Formulário Principal de Cores */}
      <div className="bg-white border border-slate-200 rounded p-4">
        <div className="border-b border-slate-200 pb-3 mb-1 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">Variáveis de Cores do Tema</h2>
          <span className="text-xs text-slate-500">
            Altere qualquer seletor para ver o reflexo imediato no app
          </span>
        </div>

        <CampoCor
          id="cor_fundo"
          label="Cor de Fundo Geral do App"
          descricao="Cor de fundo de todas as páginas, painéis e áreas de conteúdo principal (--background)."
          valor={coresPreview.cor_fundo}
          valorPadrao={CORES_PADRAO.cor_fundo}
          onChange={(v) => atualizarCorPreview('cor_fundo', v)}
        />

        <CampoCor
          id="cor_primaria"
          label="Cor Primária (Botões de Ação e Destaques)"
          descricao="Usada em botões principais, abas ativas, foco e elementos que necessitam de destaque corporativo (--primary)."
          valor={coresPreview.cor_primaria}
          valorPadrao={CORES_PADRAO.cor_primaria}
          onChange={(v) => atualizarCorPreview('cor_primaria', v)}
        />

        <CampoCor
          id="cor_sidebar_fundo"
          label="Cor de Fundo do Menu Lateral (Sidebar)"
          descricao="Cor de fundo da barra de navegação esquerda e cabeçalho de navegação (--sidebar-background)."
          valor={coresPreview.cor_sidebar_fundo}
          valorPadrao={CORES_PADRAO.cor_sidebar_fundo}
          onChange={(v) => atualizarCorPreview('cor_sidebar_fundo', v)}
        />

        <CampoCor
          id="cor_sidebar_texto"
          label="Cor do Texto do Menu Lateral"
          descricao="Cor das legendas, links e ícones da barra de navegação esquerda (--sidebar-foreground)."
          valor={coresPreview.cor_sidebar_texto}
          valorPadrao={CORES_PADRAO.cor_sidebar_texto}
          onChange={(v) => atualizarCorPreview('cor_sidebar_texto', v)}
        />

        <CampoCor
          id="cor_erro"
          label="Cor de Erros e Alertas Críticos"
          descricao="Cor aplicada a mensagens de erro, alertas de divergência, campos inválidos e ações destrutivas (--destructive)."
          valor={coresPreview.cor_erro}
          valorPadrao={CORES_PADRAO.cor_erro}
          onChange={(v) => atualizarCorPreview('cor_erro', v)}
        />
      </div>

      {/* Painel de Demonstração / Amostra dos Elementos */}
      <div className="bg-white border border-slate-200 rounded p-4 space-y-4">
        <div className="border-b border-slate-200 pb-2">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-slate-500" />
            Demonstração dos Componentes com as Cores Atuais
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Visualize como os botões, caixas de erro e menus se comportam com a combinação
            escolhida.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Amostra: Botões e Ações */}
          <div className="border border-slate-200 rounded p-3 space-y-2 bg-slate-50/50">
            <p className="text-xs font-semibold text-slate-700">Botões e Ações Primárias</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="px-3 py-1.5 rounded text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
                style={{ backgroundColor: coresPreview.cor_primaria }}
              >
                Botão Primário Ativo
              </button>

              <button
                type="button"
                className="px-3 py-1.5 rounded text-xs font-semibold border transition-colors"
                style={{
                  borderColor: coresPreview.cor_primaria,
                  color: coresPreview.cor_primaria,
                }}
              >
                Botão Contorno
              </button>

              <span
                className="text-xs font-medium underline cursor-pointer"
                style={{ color: coresPreview.cor_primaria }}
              >
                Link de Destaque
              </span>
            </div>
          </div>

          {/* Amostra: Erros e Alertas */}
          <div className="border border-slate-200 rounded p-3 space-y-2 bg-slate-50/50">
            <p className="text-xs font-semibold text-slate-700">Alerta de Erro e Destrutivo</p>
            <div
              className="p-2.5 rounded text-xs flex items-center gap-2 border"
              style={{
                backgroundColor: `${coresPreview.cor_erro}15`,
                borderColor: `${coresPreview.cor_erro}40`,
                color: coresPreview.cor_erro,
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Divergência identificada no fechamento do caixa (R$ 50,00).</span>
            </div>
            <button
              type="button"
              className="px-3 py-1 text-xs rounded text-white font-medium hover:opacity-90 transition-opacity"
              style={{ backgroundColor: coresPreview.cor_erro }}
            >
              Excluir Registro
            </button>
          </div>

          {/* Amostra: Simulação do Menu Lateral */}
          <div className="md:col-span-2 border border-slate-200 rounded p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-700">Amostra da Barra de Navegação</p>
            <div
              className="p-3 rounded flex items-center justify-between"
              style={{
                backgroundColor: coresPreview.cor_sidebar_fundo,
                color: coresPreview.cor_sidebar_texto,
              }}
            >
              <div className="flex items-center gap-3">
                <span
                  className="font-bold text-xs"
                  style={{ color: coresPreview.cor_sidebar_texto }}
                >
                  Gestão Grupo MeC
                </span>
                <span className="text-xs opacity-75">|</span>
                <span className="text-xs" style={{ color: coresPreview.cor_sidebar_texto }}>
                  Fechamento Diário
                </span>
                <span className="text-xs" style={{ color: coresPreview.cor_sidebar_texto }}>
                  Histórico
                </span>
                <span
                  className="text-xs font-bold underline"
                  style={{ color: coresPreview.cor_sidebar_texto }}
                >
                  Administração (Ativo)
                </span>
              </div>
              <span className="text-[11px] opacity-75">Visualização Prévia</span>
            </div>
          </div>
        </div>
      </div>

      {/* Barra de Ações Inferior */}
      <div className="flex items-center justify-between pt-3 border-t border-slate-200">
        <button
          type="button"
          onClick={handleRestaurar}
          disabled={isSaving || salvandoLocal}
          className="text-xs font-medium px-3 py-1.5 border border-slate-300 rounded bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
          Restaurar padrão
        </button>

        <div className="flex items-center gap-2">
          {hasChanges && (
            <button
              type="button"
              onClick={descartarPreview}
              disabled={isSaving || salvandoLocal}
              className="text-xs font-medium px-3 py-1.5 border border-slate-300 rounded bg-white text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              Descartar alterações
            </button>
          )}

          <button
            type="button"
            onClick={handleSalvar}
            disabled={isSaving || salvandoLocal}
            className="text-xs font-semibold px-4 py-1.5 rounded text-white bg-slate-900 hover:bg-slate-800 flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            {isSaving || salvandoLocal ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default AdminAparencia
