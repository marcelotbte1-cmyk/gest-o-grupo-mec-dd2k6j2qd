import React, { useState, useEffect } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { Loja, Cargo } from '@/types'
import { getLojaPorTokenAdmissao, submeterPreCadastro, PreCadastroPayload } from '@/services/rh'
import { obterCatalogoAdmissao, submeterPreCadastroPublico } from '@/services/admissaoPublica'
import {
  validarCpf,
  formatarCpf,
  formatarTelefone,
  formatarCep,
  limparCep,
  capitalizarNome,
  capitalizarCargo,
} from '@/lib/capitalizacao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import {
  User,
  FileText,
  MapPin,
  Briefcase,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Building2,
  Phone,
  Mail,
  Users,
  Search,
  Sparkles,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'

const ESTADOS_CIVIS = [
  'Solteiro(a)',
  'Casado(a)',
  'Divorciado(a)',
  'Viúvo(a)',
  'União Estável',
  'Outro',
]

export const FormularioAdmissao: React.FC = () => {
  const { token } = useParams<{ token?: string }>()
  const [searchParams] = useSearchParams()
  const tokenQuery = searchParams.get('token')
  const tokenFinal = token || tokenQuery || ''

  const { toast } = useToast()

  // Estados de inicialização
  const [loadingLoja, setLoadingLoja] = useState<boolean>(true)
  const [erroCarregamentoLojas, setErroCarregamentoLojas] = useState<string>('')
  const [lojaPreSelecionada, setLojaPreSelecionada] = useState<Loja | null>(null)
  const [todasLojas, setTodasLojas] = useState<Loja[]>([])
  const [cargosDisponiveis, setCargosDisponiveis] = useState<Cargo[]>([])

  // Etapa atual (1 a 4)
  const [etapa, setEtapa] = useState<number>(1)
  const totalEtapas = 4

  // Estado do formulário
  const [formData, setFormData] = useState<PreCadastroPayload>({
    nome_completo: '',
    cpf: '',
    rg: '',
    ctps_numero: '',
    ctps_serie: '',
    pis: '',
    data_nascimento: '',
    nacionalidade: 'Brasileira',
    estado_civil: 'Solteiro(a)',
    nome_mae: '',
    possui_filhos: false,
    qtd_filhos: 0,
    celular: '',
    email: '',
    contato_emergencia: '',
    telefone_emergencia: '',
    endereco: '',
    endereco_numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    cep: '',
    cargo_id: '',
    cargo_pretendido_nome: '',
    loja_id: '',
  })

  // Erros de validação
  const [erros, setErros] = useState<Record<string, string>>({})
  const [buscandoCep, setBuscandoCep] = useState<boolean>(false)
  const [enviando, setEnviando] = useState<boolean>(false)
  const [sucesso, setSucesso] = useState<boolean>(false)
  const [colaboradorCriadoId, setColaboradorCriadoId] = useState<string>('')

  // Carregar dados iniciais (loja por token, catálogo de lojas e cargos)
  // Utiliza a rota pública /backend/v1/admissao/catalogo para permitir carregamento sem login
  useEffect(() => {
    async function inicializar() {
      try {
        setLoadingLoja(true)
        setErroCarregamentoLojas('')

        let catalogoCarregado = false

        // 1. Tentar rota pública de catálogo no backend (sem autenticação)
        // Usa obterCatalogoAdmissao que constrói a URL absoluta com pb.baseUrl (evita rotas relativas no host estático *.goskip.app)
        try {
          const res = await obterCatalogoAdmissao(tokenFinal)

          if (res && (Array.isArray(res.lojas) || Array.isArray(res.cargos))) {
            const lojasOrdenadas = (res.lojas || [])
              .slice()
              .sort((a, b) =>
                (a.codigo || '').localeCompare(b.codigo || '', 'pt-BR', { numeric: true }),
              )
            const cargosOrdenados = (res.cargos || [])
              .slice()
              .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'))

            setTodasLojas(lojasOrdenadas)
            setCargosDisponiveis(cargosOrdenados)

            if (res.lojaSelecionada) {
              setLojaPreSelecionada(res.lojaSelecionada)
              setFormData((prev) => ({ ...prev, loja_id: res.lojaSelecionada?.id || prev.loja_id }))
            }

            if (lojasOrdenadas.length > 0) {
              catalogoCarregado = true
            }
          }
        } catch (errPublico) {
          console.warn(
            'Tentativa via /backend/v1/admissao/catalogo falhou, tentando fallback:',
            errPublico,
          )
        }

        // 2. Fallback caso a rota pública falhe (ou usuário autenticado no app)
        if (!catalogoCarregado) {
          try {
            const [lojasRes, cargosRes] = await Promise.all([
              pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
              pb.collection('cargos').getFullList<Cargo>({ filter: 'ativo = true', sort: 'nome' }),
            ])

            setTodasLojas(lojasRes)
            setCargosDisponiveis(cargosRes)

            if (lojasRes.length > 0) {
              catalogoCarregado = true
            }
          } catch (errDireto) {
            console.error('Erro ao buscar lojas e cargos diretamente do PocketBase:', errDireto)
          }
        }

        // 3. Se houver token e a loja ainda não foi resolvida
        if (tokenFinal && !lojaPreSelecionada) {
          try {
            const lj = await getLojaPorTokenAdmissao(tokenFinal)
            if (lj) {
              setLojaPreSelecionada(lj)
              setFormData((prev) => ({ ...prev, loja_id: lj.id }))
            }
          } catch (errToken) {
            console.warn('Aviso ao resolver loja por token:', errToken)
          }
        }

        // 4. Se não conseguiu carregar nenhuma loja, alertar o usuário com mensagem clara
        if (!catalogoCarregado && !lojaPreSelecionada) {
          setErroCarregamentoLojas(
            'Não foi possível carregar a lista de lojas — tente recarregar a página.',
          )
        }
      } catch (err) {
        console.error('Erro ao inicializar formulário de admissão:', err)
        setErroCarregamentoLojas(
          'Não foi possível carregar a lista de lojas — tente recarregar a página.',
        )
      } finally {
        setLoadingLoja(false)
      }
    }

    inicializar()
  }, [tokenFinal])

  // Busca automática de CEP via ViaCEP
  const handleBuscarCep = async (cepParaBuscar: string) => {
    const limpo = limparCep(cepParaBuscar)
    if (limpo.length !== 8) return

    try {
      setBuscandoCep(true)
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`)
      const data = await res.json()

      if (!data.erro) {
        setFormData((prev) => ({
          ...prev,
          endereco:
            prev.endereco || data.logradouro
              ? capitalizarNome(data.logradouro || '')
              : prev.endereco,
          bairro: prev.bairro || data.bairro ? capitalizarNome(data.bairro || '') : prev.bairro,
          cidade:
            prev.cidade || data.localidade ? capitalizarNome(data.localidade || '') : prev.cidade,
        }))
        toast({
          title: 'Endereço encontrado!',
          description: `${data.logradouro || ''}, ${data.bairro || ''} - ${data.localidade || ''}`,
        })
      }
    } catch (e) {
      console.warn('Erro ao consultar ViaCEP:', e)
    } finally {
      setBuscandoCep(false)
    }
  }

  // Validação de cada etapa
  const validarEtapaAtual = (): boolean => {
    const novosErros: Record<string, string> = {}

    if (etapa === 1) {
      // Etapa 1: Dados Pessoais
      if (!formData.nome_completo.trim()) {
        novosErros.nome_completo = 'Informe seu nome completo.'
      } else if (formData.nome_completo.trim().split(/\s+/).length < 2) {
        novosErros.nome_completo = 'Informe ao menos nome e sobrenome.'
      }

      if (!formData.cpf.trim()) {
        novosErros.cpf = 'Informe seu CPF.'
      } else if (!validarCpf(formData.cpf)) {
        novosErros.cpf = 'CPF inválido. Verifique os dígitos.'
      }

      if (!formData.data_nascimento) {
        novosErros.data_nascimento = 'Informe sua data de nascimento.'
      }

      if (!formData.nome_mae?.trim()) {
        novosErros.nome_mae = 'Informe o nome completo da mãe.'
      }

      if (!formData.estado_civil) {
        novosErros.estado_civil = 'Selecione seu estado civil.'
      }
    } else if (etapa === 2) {
      // Etapa 2: Documentos e Família
      if (!formData.rg?.trim()) {
        novosErros.rg = 'Informe o número do seu RG.'
      }
    } else if (etapa === 3) {
      // Etapa 3: Contatos e Endereço
      if (!formData.celular?.trim()) {
        novosErros.celular = 'Informe o seu número de celular / WhatsApp.'
      } else if (formData.celular.replace(/\D/g, '').length < 10) {
        novosErros.celular = 'Celular incompleto com DDD (ex: 12 99999-9999).'
      }

      if (!formData.email?.trim()) {
        novosErros.email = 'Informe seu e-mail pessoal.'
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
        novosErros.email = 'E-mail com formato inválido.'
      }

      if (!formData.contato_emergencia?.trim()) {
        novosErros.contato_emergencia = 'Informe o nome do contato de emergência.'
      }

      if (!formData.telefone_emergencia?.trim()) {
        novosErros.telefone_emergencia = 'Informe o telefone do contato de emergência.'
      } else if (formData.telefone_emergencia.replace(/\D/g, '').length < 10) {
        novosErros.telefone_emergencia = 'Telefone de emergência incompleto com DDD.'
      }

      if (!formData.cep?.trim()) {
        novosErros.cep = 'Informe o CEP.'
      }

      if (!formData.endereco?.trim()) {
        novosErros.endereco = 'Informe o endereço (rua/avenida).'
      }

      if (!formData.endereco_numero?.trim()) {
        novosErros.endereco_numero = 'Informe o número (ou S/N).'
      }

      if (!formData.bairro?.trim()) {
        novosErros.bairro = 'Informe o bairro.'
      }

      if (!formData.cidade?.trim()) {
        novosErros.cidade = 'Informe a cidade.'
      }
    } else if (etapa === 4) {
      // Etapa 4: Vaga Pretendida e Loja
      if (!formData.loja_id) {
        novosErros.loja_id = 'Selecione a unidade do Grupo MeC onde deseja trabalhar.'
      }
      if (!formData.cargo_id && !formData.cargo_pretendido_nome?.trim()) {
        novosErros.cargo_id = 'Selecione ou digite o cargo pretendido.'
      }
    }

    setErros(novosErros)
    return Object.keys(novosErros).length === 0
  }

  const avancarEtapa = () => {
    if (validarEtapaAtual()) {
      setEtapa((prev) => Math.min(prev + 1, totalEtapas))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      toast({
        title: 'Verifique os campos obrigatórios',
        description: 'Algumas informações precisam ser preenchidas antes de continuar.',
        variant: 'destructive',
      })
    }
  }

  const voltarEtapa = () => {
    setEtapa((prev) => Math.max(prev - 1, 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Envio final
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validarEtapaAtual()) return

    setEnviando(true)
    try {
      // Tentar submissão pública direta via endpoint com baseUrl absoluta
      let criadoId = ''
      try {
        const resSubmissao = await submeterPreCadastroPublico({
          token: tokenFinal || undefined,
          ...formData,
          nome_completo: capitalizarNome(formData.nome_completo.trim()),
          nome_mae: formData.nome_mae ? capitalizarNome(formData.nome_mae.trim()) : '',
          endereco: formData.endereco ? capitalizarNome(formData.endereco.trim()) : '',
          bairro: formData.bairro ? capitalizarNome(formData.bairro.trim()) : '',
          cidade: formData.cidade ? capitalizarNome(formData.cidade.trim()) : '',
          cargo_pretendido_nome: formData.cargo_pretendido_nome
            ? capitalizarCargo(formData.cargo_pretendido_nome.trim())
            : '',
          contato_emergencia: formData.contato_emergencia.trim(),
          telefone_emergencia: formData.telefone_emergencia.trim(),
        } as any)
        criadoId = resSubmissao.id || (resSubmissao.colaborador?.id as string) || ''
      } catch (errPublico: any) {
        // Se for erro de validação (ex: CPF duplicado), propaga direto sem fallback
        if (
          errPublico?.message &&
          (errPublico.message.includes('já possui cadastro') ||
            errPublico.message.includes('CPF inválido') ||
            errPublico.message.includes('obrigatória'))
        ) {
          throw errPublico
        }
        // Fallback para submeterPreCadastro de rh.ts (que também usa baseUrl absoluta)
        const criadoFallback = await submeterPreCadastro({
          token: tokenFinal || undefined,
          ...formData,
          nome_completo: capitalizarNome(formData.nome_completo.trim()),
          nome_mae: formData.nome_mae ? capitalizarNome(formData.nome_mae.trim()) : '',
          endereco: formData.endereco ? capitalizarNome(formData.endereco.trim()) : '',
          bairro: formData.bairro ? capitalizarNome(formData.bairro.trim()) : '',
          cidade: formData.cidade ? capitalizarNome(formData.cidade.trim()) : '',
          cargo_pretendido_nome: formData.cargo_pretendido_nome
            ? capitalizarCargo(formData.cargo_pretendido_nome.trim())
            : '',
          contato_emergencia: formData.contato_emergencia.trim(),
          telefone_emergencia: formData.telefone_emergencia.trim(),
        } as any)
        criadoId = criadoFallback.id
      }

      setColaboradorCriadoId(criadoId)
      setSucesso(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err: any) {
      console.error('Erro ao enviar pré-cadastro:', err)
      toast({
        title: 'Não foi possível enviar o formulário',
        description: err?.message || 'Falha na comunicação com o servidor.',
        variant: 'destructive',
      })
    } finally {
      setEnviando(false)
    }
  }

  if (loadingLoja) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-amber-50/50 via-slate-50 to-white flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 border-4 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-700">Carregando formulário de admissão...</p>
        </div>
      </div>
    )
  }

  if (sucesso) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-amber-50/50 via-slate-50 to-white flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-emerald-200 shadow-xl bg-white text-center">
          <CardHeader className="pt-8 pb-4">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3 shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <CardTitle className="text-xl font-bold text-slate-900">
              Pré-Cadastro Enviado com Sucesso!
            </CardTitle>
            <CardDescription className="text-xs text-slate-600 mt-2 leading-relaxed">
              Olá,{' '}
              <strong className="text-slate-800">{capitalizarNome(formData.nome_completo)}</strong>!
              Seus dados foram recebidos pelo setor de RH do <strong>Grupo MeC</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pb-8">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-left text-xs space-y-1.5 text-slate-600">
              <p>
                <strong>Situação:</strong>{' '}
                <span className="text-amber-700 font-medium">
                  Pré-cadastro pendente de aprovação
                </span>
              </p>
              <p>
                <strong>Loja:</strong>{' '}
                {lojaPreSelecionada?.nome ||
                  todasLojas.find((l) => l.id === formData.loja_id)?.nome ||
                  'Loja do Convite'}
              </p>
              <p>
                <strong>CPF:</strong> {formatarCpf(formData.cpf)}
              </p>
            </div>
            <p className="text-[11px] text-slate-500">
              Nossa equipe do RH fará a conferência das informações para a geração do seu contrato
              de trabalho. Fique atento ao seu WhatsApp e e-mail!
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50/60 via-slate-50 to-slate-100 py-6 px-3 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Top Header Institucional */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-amber-700" />
            Grupo MeC • Admissão de Colaborador
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Formulário de Pré-Cadastro
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            {lojaPreSelecionada ? (
              <span>
                Vaga para a unidade <strong>{lojaPreSelecionada.nome}</strong> (
                {lojaPreSelecionada.codigo}).
              </span>
            ) : (
              <span>
                Preencha as etapas abaixo com atenção para início do seu processo admissional.
              </span>
            )}
          </p>
        </div>

        {/* Barra de Progresso Mobile-First */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-2">
            <span>
              Etapa {etapa} de {totalEtapas}:{' '}
              <span className="text-amber-700">
                {etapa === 1 && 'Dados Pessoais'}
                {etapa === 2 && 'Documentos & Família'}
                {etapa === 3 && 'Contatos & Endereço'}
                {etapa === 4 && 'Cargo & Loja'}
              </span>
            </span>
            <span className="text-slate-400 font-mono text-[11px]">
              {Math.round((etapa / totalEtapas) * 100)}%
            </span>
          </div>

          <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-amber-600 h-full rounded-full transition-all duration-300"
              style={{ width: `${(etapa / totalEtapas) * 100}%` }}
            />
          </div>

          {/* Mini-indicadores das 4 etapas */}
          <div className="grid grid-cols-4 gap-1 mt-3">
            {[1, 2, 3, 4].map((num) => (
              <button
                key={num}
                type="button"
                disabled={num > etapa}
                onClick={() => num < etapa && setEtapa(num)}
                className={`text-[10px] sm:text-xs py-1 px-1 rounded text-center transition-colors font-medium truncate ${
                  num === etapa
                    ? 'bg-amber-600 text-white shadow-sm'
                    : num < etapa
                      ? 'bg-amber-100 text-amber-900 cursor-pointer hover:bg-amber-200'
                      : 'bg-slate-50 text-slate-400 cursor-not-allowed'
                }`}
              >
                {num === 1 && '1. Pessoal'}
                {num === 2 && '2. Docs'}
                {num === 3 && '3. Endereço'}
                {num === 4 && '4. Função'}
              </button>
            ))}
          </div>
        </div>

        {/* Formulário Principal */}
        <Card className="border-slate-200 shadow-lg bg-white overflow-hidden">
          <form onSubmit={handleSubmit}>
            <CardContent className="p-4 sm:p-6 space-y-4">
              {/* ETAPA 1: DADOS PESSOAIS */}
              {etapa === 1 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="border-b border-slate-100 pb-2">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <User className="w-4 h-4 text-amber-600" />
                      1. Identificação e Dados Pessoais
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Informe seu nome exatamente como no seu documento oficial.
                    </p>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
                    <Input
                      placeholder="Ex: Maria de Oliveira Santos"
                      value={formData.nome_completo}
                      onChange={(e) => {
                        const val = e.target.value
                        setFormData({ ...formData, nome_completo: val })
                        if (erros.nome_completo) setErros({ ...erros, nome_completo: '' })
                      }}
                      onBlur={() => {
                        if (formData.nome_completo) {
                          setFormData((prev) => ({
                            ...prev,
                            nome_completo: capitalizarNome(prev.nome_completo),
                          }))
                        }
                      }}
                      className={`text-sm mt-1 h-10 ${erros.nome_completo ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                    />
                    {erros.nome_completo && (
                      <p className="text-[11px] text-red-600 mt-1">{erros.nome_completo}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">CPF *</Label>
                      <Input
                        placeholder="000.000.000-00"
                        value={formData.cpf}
                        onChange={(e) => {
                          const formatado = formatarCpf(e.target.value)
                          setFormData({ ...formData, cpf: formatado })
                          if (erros.cpf) setErros({ ...erros, cpf: '' })
                        }}
                        maxLength={14}
                        className={`text-sm mt-1 h-10 font-mono ${erros.cpf ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.cpf && <p className="text-[11px] text-red-600 mt-1">{erros.cpf}</p>}
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Data de Nascimento *
                      </Label>
                      <Input
                        type="date"
                        value={formData.data_nascimento}
                        onChange={(e) => {
                          setFormData({ ...formData, data_nascimento: e.target.value })
                          if (erros.data_nascimento) setErros({ ...erros, data_nascimento: '' })
                        }}
                        className={`text-sm mt-1 h-10 ${erros.data_nascimento ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.data_nascimento && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.data_nascimento}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">Estado Civil *</Label>
                      <Select
                        value={formData.estado_civil}
                        onValueChange={(val) => {
                          setFormData({ ...formData, estado_civil: val })
                          if (erros.estado_civil) setErros({ ...erros, estado_civil: '' })
                        }}
                      >
                        <SelectTrigger className="text-sm mt-1 h-10">
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {ESTADOS_CIVIS.map((ec) => (
                            <SelectItem key={ec} value={ec}>
                              {ec}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {erros.estado_civil && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.estado_civil}</p>
                      )}
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">Nacionalidade</Label>
                      <Input
                        placeholder="Brasileira"
                        value={formData.nacionalidade}
                        onChange={(e) =>
                          setFormData({ ...formData, nacionalidade: e.target.value })
                        }
                        className="text-sm mt-1 h-10"
                      />
                    </div>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Nome Completo da Mãe *
                    </Label>
                    <Input
                      placeholder="Nome completo da mãe conforme certidão/RG"
                      value={formData.nome_mae}
                      onChange={(e) => {
                        setFormData({ ...formData, nome_mae: e.target.value })
                        if (erros.nome_mae) setErros({ ...erros, nome_mae: '' })
                      }}
                      onBlur={() => {
                        if (formData.nome_mae) {
                          setFormData((prev) => ({
                            ...prev,
                            nome_mae: capitalizarNome(prev.nome_mae),
                          }))
                        }
                      }}
                      className={`text-sm mt-1 h-10 ${erros.nome_mae ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                    />
                    {erros.nome_mae && (
                      <p className="text-[11px] text-red-600 mt-1">{erros.nome_mae}</p>
                    )}
                  </div>
                </div>
              )}

              {/* ETAPA 2: DOCUMENTOS E FILHOS */}
              {etapa === 2 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="border-b border-slate-100 pb-2">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-amber-600" />
                      2. Documentação Profissional e Família
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Dados trabalhistas necessários para o registro contratual (CLT).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">RG *</Label>
                      <Input
                        placeholder="Número do RG"
                        value={formData.rg}
                        onChange={(e) => {
                          setFormData({ ...formData, rg: e.target.value })
                          if (erros.rg) setErros({ ...erros, rg: '' })
                        }}
                        className={`text-sm mt-1 h-10 ${erros.rg ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.rg && <p className="text-[11px] text-red-600 mt-1">{erros.rg}</p>}
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">PIS / PASEP</Label>
                      <Input
                        placeholder="Número do PIS (se possuir)"
                        value={formData.pis}
                        onChange={(e) => setFormData({ ...formData, pis: e.target.value })}
                        className="text-sm mt-1 h-10"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        CTPS Nº (Carteira de Trabalho)
                      </Label>
                      <Input
                        placeholder="Ex: 0012345"
                        value={formData.ctps_numero}
                        onChange={(e) => setFormData({ ...formData, ctps_numero: e.target.value })}
                        className="text-sm mt-1 h-10"
                      />
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">CTPS Série</Label>
                      <Input
                        placeholder="Ex: 001"
                        value={formData.ctps_serie}
                        onChange={(e) => setFormData({ ...formData, ctps_serie: e.target.value })}
                        className="text-sm mt-1 h-10"
                      />
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-800">
                        Possui filhos / dependentes?
                      </Label>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={formData.possui_filhos ? 'default' : 'outline'}
                          onClick={() => setFormData({ ...formData, possui_filhos: true })}
                          className={`h-8 text-xs ${formData.possui_filhos ? 'bg-amber-600 hover:bg-amber-700 text-white' : ''}`}
                        >
                          Sim
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={!formData.possui_filhos ? 'default' : 'outline'}
                          onClick={() =>
                            setFormData({ ...formData, possui_filhos: false, qtd_filhos: 0 })
                          }
                          className={`h-8 text-xs ${!formData.possui_filhos ? 'bg-slate-700 text-white' : ''}`}
                        >
                          Não
                        </Button>
                      </div>
                    </div>

                    {formData.possui_filhos && (
                      <div className="pt-2 border-t border-slate-200 animate-in fade-in duration-200">
                        <Label className="text-xs font-semibold text-slate-700">
                          Quantidade de Filhos
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          max={20}
                          value={formData.qtd_filhos || 1}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              qtd_filhos: Math.max(1, parseInt(e.target.value, 10) || 1),
                            })
                          }
                          className="text-sm mt-1 h-10 w-32"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ETAPA 3: CONTATOS E ENDEREÇO */}
              {etapa === 3 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="border-b border-slate-100 pb-2">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <Phone className="w-4 h-4 text-amber-600" />
                      3. Contatos e Endereço Residencial
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      O CEP preenche rua, bairro e cidade automaticamente.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Celular / WhatsApp Pessoal *
                      </Label>
                      <Input
                        placeholder="(12) 99999-9999"
                        value={formData.celular}
                        onChange={(e) => {
                          const formatado = formatarTelefone(e.target.value)
                          setFormData({ ...formData, celular: formatado })
                          if (erros.celular) setErros({ ...erros, celular: '' })
                        }}
                        maxLength={15}
                        className={`text-sm mt-1 h-10 ${erros.celular ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.celular && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.celular}</p>
                      )}
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        E-mail Pessoal *
                      </Label>
                      <Input
                        type="email"
                        placeholder="seuemail@exemplo.com"
                        value={formData.email}
                        onChange={(e) => {
                          setFormData({ ...formData, email: e.target.value })
                          if (erros.email) setErros({ ...erros, email: '' })
                        }}
                        className={`text-sm mt-1 h-10 ${erros.email ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.email && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.email}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Contato de Emergência (Nome) *
                      </Label>
                      <Input
                        placeholder="Ex: Maria da Silva (Mãe)"
                        value={formData.contato_emergencia}
                        onChange={(e) => {
                          setFormData({ ...formData, contato_emergencia: e.target.value })
                          if (erros.contato_emergencia)
                            setErros({ ...erros, contato_emergencia: '' })
                        }}
                        className={`text-sm mt-1 h-10 ${erros.contato_emergencia ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.contato_emergencia && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.contato_emergencia}</p>
                      )}
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Telefone do Contato de Emergência *
                      </Label>
                      <Input
                        placeholder="(12) 99999-9999"
                        value={formData.telefone_emergencia}
                        onChange={(e) => {
                          const formatado = formatarTelefone(e.target.value)
                          setFormData({ ...formData, telefone_emergencia: formatado })
                          if (erros.telefone_emergencia)
                            setErros({ ...erros, telefone_emergencia: '' })
                        }}
                        maxLength={15}
                        className={`text-sm mt-1 h-10 font-mono ${erros.telefone_emergencia ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.telefone_emergencia && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.telefone_emergencia}</p>
                      )}
                    </div>
                  </div>

                  {/* Endereço com Busca Automática de CEP */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <Label className="text-xs font-semibold text-slate-700">CEP *</Label>
                        <div className="relative mt-1">
                          <Input
                            placeholder="00000-000"
                            value={formData.cep}
                            onChange={(e) => {
                              const formatado = formatarCep(e.target.value)
                              setFormData({ ...formData, cep: formatado })
                              if (erros.cep) setErros({ ...erros, cep: '' })
                              if (limparCep(formatado).length === 8) {
                                handleBuscarCep(formatado)
                              }
                            }}
                            maxLength={9}
                            className={`text-sm h-10 pr-8 ${erros.cep ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                          />
                          {buscandoCep && (
                            <div className="absolute right-2.5 top-2.5 w-4 h-4 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
                          )}
                        </div>
                        {erros.cep && <p className="text-[11px] text-red-600 mt-1">{erros.cep}</p>}
                      </div>

                      <div className="sm:col-span-2 flex items-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={buscandoCep || limparCep(formData.cep).length !== 8}
                          onClick={() => handleBuscarCep(formData.cep || '')}
                          className="h-10 text-xs w-full sm:w-auto text-amber-800 border-amber-300 hover:bg-amber-50"
                        >
                          <Search className="w-3.5 h-3.5 mr-1.5" />
                          Buscar CEP
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-3">
                        <Label className="text-xs font-semibold text-slate-700">
                          Logradouro / Rua *
                        </Label>
                        <Input
                          placeholder="Rua, Avenida, Praça..."
                          value={formData.endereco}
                          onChange={(e) => {
                            setFormData({ ...formData, endereco: e.target.value })
                            if (erros.endereco) setErros({ ...erros, endereco: '' })
                          }}
                          onBlur={() => {
                            if (formData.endereco) {
                              setFormData((prev) => ({
                                ...prev,
                                endereco: capitalizarNome(prev.endereco),
                              }))
                            }
                          }}
                          className={`text-sm mt-1 h-10 ${erros.endereco ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                        />
                        {erros.endereco && (
                          <p className="text-[11px] text-red-600 mt-1">{erros.endereco}</p>
                        )}
                      </div>

                      <div>
                        <Label className="text-xs font-semibold text-slate-700">Número *</Label>
                        <Input
                          placeholder="123 ou S/N"
                          value={formData.endereco_numero}
                          onChange={(e) => {
                            setFormData({ ...formData, endereco_numero: e.target.value })
                            if (erros.endereco_numero) setErros({ ...erros, endereco_numero: '' })
                          }}
                          className={`text-sm mt-1 h-10 ${erros.endereco_numero ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                        />
                        {erros.endereco_numero && (
                          <p className="text-[11px] text-red-600 mt-1">{erros.endereco_numero}</p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <Label className="text-xs font-semibold text-slate-700">Complemento</Label>
                        <Input
                          placeholder="Apto, Bloco..."
                          value={formData.complemento}
                          onChange={(e) =>
                            setFormData({ ...formData, complemento: e.target.value })
                          }
                          className="text-sm mt-1 h-10"
                        />
                      </div>

                      <div>
                        <Label className="text-xs font-semibold text-slate-700">Bairro *</Label>
                        <Input
                          placeholder="Bairro"
                          value={formData.bairro}
                          onChange={(e) => {
                            setFormData({ ...formData, bairro: e.target.value })
                            if (erros.bairro) setErros({ ...erros, bairro: '' })
                          }}
                          onBlur={() => {
                            if (formData.bairro) {
                              setFormData((prev) => ({
                                ...prev,
                                bairro: capitalizarNome(prev.bairro),
                              }))
                            }
                          }}
                          className={`text-sm mt-1 h-10 ${erros.bairro ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                        />
                        {erros.bairro && (
                          <p className="text-[11px] text-red-600 mt-1">{erros.bairro}</p>
                        )}
                      </div>

                      <div>
                        <Label className="text-xs font-semibold text-slate-700">Cidade *</Label>
                        <Input
                          placeholder="Cidade"
                          value={formData.cidade}
                          onChange={(e) => {
                            setFormData({ ...formData, cidade: e.target.value })
                            if (erros.cidade) setErros({ ...erros, cidade: '' })
                          }}
                          onBlur={() => {
                            if (formData.cidade) {
                              setFormData((prev) => ({
                                ...prev,
                                cidade: capitalizarNome(prev.cidade),
                              }))
                            }
                          }}
                          className={`text-sm mt-1 h-10 ${erros.cidade ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                        />
                        {erros.cidade && (
                          <p className="text-[11px] text-red-600 mt-1">{erros.cidade}</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ETAPA 4: VAGA PRETENDIDA E LOJA */}
              {etapa === 4 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="border-b border-slate-100 pb-2">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-amber-600" />
                      4. Cargo Pretendido e Unidade de Trabalho
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Confirme a unidade do Grupo MeC e a função que você irá exercer.
                    </p>
                  </div>

                  {/* Unidade / Loja: vinculada ao convite ou selecionável no link genérico */}
                  {lojaPreSelecionada ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 space-y-1">
                      <span className="text-xs font-semibold text-slate-600 block">
                        Unidade / Loja de Trabalho *
                      </span>
                      <p className="text-sm font-semibold text-slate-900">
                        {lojaPreSelecionada.codigo ? `${lojaPreSelecionada.codigo} - ` : ''}
                        {lojaPreSelecionada.nome}
                      </p>
                      <p className="text-xs text-slate-500">
                        Unidade vinculada automaticamente pelo convite de admissão.
                      </p>
                    </div>
                  ) : (
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Unidade / Loja de Trabalho *
                      </Label>
                      {erroCarregamentoLojas ? (
                        <div className="mt-1 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">{erroCarregamentoLojas}</p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => window.location.reload()}
                              className="mt-2 text-xs h-7 border-red-300 text-red-800 hover:bg-red-100"
                            >
                              Recarregar página
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Select
                          value={formData.loja_id}
                          onValueChange={(val) => {
                            setFormData({ ...formData, loja_id: val })
                            if (erros.loja_id) setErros({ ...erros, loja_id: '' })
                          }}
                        >
                          <SelectTrigger
                            className={`text-sm mt-1 h-10 ${erros.loja_id ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                          >
                            <SelectValue placeholder="Selecione a loja onde deseja trabalhar" />
                          </SelectTrigger>
                          <SelectContent>
                            {todasLojas.map((l) => (
                              <SelectItem key={l.id} value={l.id}>
                                {l.codigo ? `${l.codigo} - ` : ''}
                                {l.nome}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {erros.loja_id && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.loja_id}</p>
                      )}
                    </div>
                  )}

                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Cargo Pretendido *
                    </Label>
                    <Select
                      value={formData.cargo_id}
                      onValueChange={(val) => {
                        setFormData({ ...formData, cargo_id: val, cargo_pretendido_nome: '' })
                        if (erros.cargo_id) setErros({ ...erros, cargo_id: '' })
                      }}
                    >
                      <SelectTrigger className="text-sm mt-1 h-10">
                        <SelectValue placeholder="Selecione na lista ou digite abaixo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="outro">
                          -- Outro Cargo (digitar manualmente) --
                        </SelectItem>
                        {cargosDisponiveis.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {(!formData.cargo_id || formData.cargo_id === 'outro') && (
                    <div className="animate-in fade-in duration-200">
                      <Label className="text-xs font-semibold text-slate-700">
                        Nome do Cargo Pretendido *
                      </Label>
                      <Input
                        placeholder="Ex: Operador de Caixa, Vendedor..."
                        value={formData.cargo_pretendido_nome}
                        onChange={(e) => {
                          setFormData({ ...formData, cargo_pretendido_nome: e.target.value })
                          if (erros.cargo_id) setErros({ ...erros, cargo_id: '' })
                        }}
                        onBlur={() => {
                          if (formData.cargo_pretendido_nome) {
                            setFormData((prev) => ({
                              ...prev,
                              cargo_pretendido_nome: capitalizarCargo(
                                prev.cargo_pretendido_nome || '',
                              ),
                            }))
                          }
                        }}
                        className={`text-sm mt-1 h-10 ${erros.cargo_id ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                      />
                      {erros.cargo_id && (
                        <p className="text-[11px] text-red-600 mt-1">{erros.cargo_id}</p>
                      )}
                    </div>
                  )}

                  {/* Resumo Final antes do envio */}
                  <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs space-y-1.5 text-amber-900 mt-4">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <ShieldCheck className="w-4 h-4 text-amber-700" />
                      Resumo da Admissão
                    </div>
                    <p>
                      <strong>Colaborador:</strong> {capitalizarNome(formData.nome_completo) || '-'}
                    </p>
                    <p>
                      <strong>CPF:</strong> {formatarCpf(formData.cpf) || '-'}
                    </p>
                    <p>
                      <strong>Celular:</strong> {formData.celular || '-'}
                    </p>
                    <p>
                      <strong>E-mail:</strong> {formData.email || '-'}
                    </p>
                    <p className="text-[11px] text-amber-800 pt-1">
                      Ao clicar em "Confirmar e Enviar Admissão", seus dados serão salvos como
                      <strong> Pré-cadastro pendente de aprovação</strong> e o RH do Grupo MeC será
                      notificado para validação e emissão do seu contrato.
                    </p>
                  </div>
                </div>
              )}

              {/* Botões de Ação Inferiores */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
                {etapa > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={voltarEtapa}
                    disabled={enviando}
                    className="text-xs h-10 px-4 text-slate-700"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                    Voltar
                  </Button>
                ) : (
                  <div />
                )}

                {etapa < totalEtapas ? (
                  <Button
                    type="button"
                    onClick={avancarEtapa}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-10 px-5 font-medium ml-auto"
                  >
                    Próxima Etapa
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={enviando}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-10 px-6 font-semibold shadow-md ml-auto"
                  >
                    {enviando ? (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        Enviando Admissão...
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Confirmar e Enviar Admissão
                      </span>
                    )}
                  </Button>
                )}
              </div>
            </CardContent>
          </form>
        </Card>

        {/* Rodapé Seguro */}
        <p className="text-[11px] text-center text-slate-400">
          Formulário oficial de admissão integrado ao sistema de Recursos Humanos do Grupo MeC.
        </p>
      </div>
    </div>
  )
}

export default FormularioAdmissao
