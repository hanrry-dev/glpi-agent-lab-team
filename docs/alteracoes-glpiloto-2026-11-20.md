# Alterações do GLPILoto — 20/11/2026

## Objetivo

Este documento registra as mudanças feitas no GLPILoto para integrar o
assistente de IA ao GLPI, permitir a abertura manual de chamados e facilitar a
investigação das falhas HTTP 502.

## Resumo das mudanças

### Assistente com LangChain

O backend passou a criar um agente LangChain com provedor configurável:

- `AI_PROVIDER=gemini` usa Gemini, com `GEMINI_API_KEY` e `GEMINI_MODEL`.
- `AI_PROVIDER=ollama` usa um modelo servido localmente pelo Ollama, com
  `OLLAMA_BASE_URL` e `OLLAMA_MODEL`.
- O modelo Gemini padrão é `gemini-3.6-flash`.

Essa configuração permite testar com Gemini e trocar para Ollama sem alterar
o frontend. A chave do provedor fica no backend, em variáveis de ambiente.

### Consultas aos chamados

A ferramenta LangChain `consultar_chamados` consulta os chamados do GLPI,
percorre as páginas disponíveis e permite filtrar por texto em título,
categoria ou status. Ela retorna resumos e contagens por situação, sem enviar
descrições privadas dos chamados ao modelo.

### Busca na base de conhecimento

A ferramenta `consultar_artigos` pesquisa na rota `/Knowledgebase/Article`
documentada em [`glpi.http`](../glpi.http) e percorre o catálogo paginado do
GLPI. O agente decide quando chamá-la, dando prioridade a essa fonte para
dúvidas sobre procedimentos internos. A busca ignora acentos e pontuação,
remove palavras comuns e classifica candidatos pela cobertura dos termos,
trata `e-mail` e `email` como equivalentes, tolera uma edição em tokens com
pelo menos cinco letras e dá mais peso a título e descrição. Até dez
candidatos são enviados ao agente, incluindo descrição e conteúdo HTML
convertido para texto. Mensagens recentes da conversa são combinadas à
pergunta atual para ajudar a recuperar artigos em perguntas de continuação.
O catálogo completo recuperado é mantido em cache na memória por 120 segundos,
com atualização automática após o TTL; cada processo do backend mantém seu
próprio cache. Mudanças feitas no GLPI podem levar até 120 segundos para
aparecer. Falhas ao consultar o GLPI não são armazenadas no cache. Os logs
registram `status=hit` ou `status=miss` e um identificador derivado da mensagem,
sem gravar o texto do usuário.
Um artigo consultado pelo ID só pode fundamentar uma resposta de procedimento
se também estiver entre os candidatos encontrados pela mensagem original.

O agente também tem ferramentas de leitura para consultar sessão, listar
chamados, detalhar um chamado e sua timeline, listar artigos e consultar um
artigo pelo ID. Essas ferramentas correspondem às consultas GET documentadas
em `glpi.http`; operações POST permanecem fora do agente.

Essa é uma busca textual, não semântica: o projeto não adiciona embeddings ou
um banco vetorial. O conteúdo dos artigos selecionados é enviado ao provedor
configurado para que ele possa fundamentar a resposta.

### Resposta conversacional baseada em evidências

O agente decide quando consultar artigos ou outros GETs, usando a mensagem e
o histórico recente para entender o contexto. O backend não busca artigos nem
repete a análise automaticamente caso o agente escolha não usar essa
ferramenta. Respostas factuais devem declarar a fonte e apresentar trechos
literais dos resultados consultados; o backend valida a origem, ID e
existência dos trechos antes de exibi-las. A IA pode sintetizar e explicar os
dados em linguagem natural, combinar evidências de diferentes consultas e
fazer perguntas curtas para esclarecer pedidos ambíguos. Saudações e
agradecimentos podem ser respondidos sem consulta, desde que não incluam
alegações factuais internas. Sem evidência para uma resposta factual ou
procedimento, o backend rejeita a resposta e usa o fallback contextual; não
usa conhecimento prévio do modelo como fonte para fatos internos.

O agente não dispõe de ferramentas de busca web. A relevância semântica é
avaliada pelo modelo e não pode ser garantida apenas por software. Como a
decisão de consultar artigos é do agente, uma decisão equivocada de não
consultar pode resultar em fallback. O encaminhamento é informativo: não
notifica um técnico nem cria um chamado. Para perguntas sobre contagens, as
citações usam a chave da métrica (por exemplo, `abertos`) e são validadas
contra os totais retornados pela listagem.

O agente não dispõe de ferramentas de busca web. A relevância semântica ainda
é avaliada pelo modelo e não pode ser garantida apenas por software; a
validação de trechos e IDs reduz respostas sem base, mas não elimina todo
possível erro do modelo. O encaminhamento é uma mensagem informativa: não
notifica um técnico nem cria um chamado.

### Abertura manual de chamados

O formulário do frontend passou a criar chamados reais no GLPI. As categorias
são carregadas do próprio GLPI; título, descrição, categoria e urgência são
validados pelo backend. O nome de usuário local é acrescentado ao conteúdo do
chamado.

A criação continua sendo uma ação manual, confirmada pelo usuário. O agente de
IA tem somente ferramentas de leitura: não cria, altera nem cancela chamados.

### Integração e correção do HTTP 502

O cliente GLPI ganhou suporte a requisições GET e POST, paginação de chamados,
categorias e artigos, além da criação de chamados. A autenticação OAuth mantém
o token em cache e tenta renová-lo quando necessário.

Durante a investigação dos 502, foi reproduzido um erro HTTP 400 do GLPI com a
mensagem “Corpo JSON inválido”. A causa era o envio do cabeçalho
`Content-Type: application/json` em requisições GET sem corpo. O cabeçalho
explícito foi removido; o HTTPX continua definindo o tipo de conteúdo
automaticamente para requisições POST com JSON.

### Logs e erros do provedor

As falhas do provedor de IA registram o provedor selecionado, a classe da
exceção e o status HTTP, quando disponível. Chaves, prompts e conteúdo de
chamados não são incluídos nesses logs.

O backend responde com:

- `503` quando a configuração do provedor está ausente ou inválida;
- `502` quando o provedor de IA ou o GLPI falha durante uma consulta.

## Fluxo das requisições

```text
Frontend autenticado com JWT
    ├── Chat ──> FastAPI ──> agente LangChain
    │                          ├── GET sessão/chamados/timeline ──> API do GLPI
    │                          └── GET artigos (se necessário; mensagem original) ──> API do GLPI
    │                          └── validação de fonte/evidência ──> resposta ou encaminhamento fixo
    └── Formulário manual ──> FastAPI ──> criação de chamado no GLPI
```

## Endpoints envolvidos

| Método | Endpoint | Finalidade |
|---|---|---|
| `GET` | `/api/glpi/tickets` | Consultar chamados do GLPI |
| `GET` | `/api/glpi/categories` | Carregar categorias para o formulário |
| `POST` | `/api/glpi/tickets` | Criar um chamado manual |
| `POST` | `/api/ai/chat` | Enviar mensagem e histórico ao agente |

As rotas que acessam o GLPI e a IA exigem autenticação JWT. A busca de artigos
é uma ferramenta interna do agente e não adiciona um endpoint público
específico.

## Configuração

Use [`backend/.env.example`](../backend/.env.example) como referência para
criar `backend/.env`. As variáveis de IA relevantes são:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.6-flash
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2
```

Configure também as credenciais OAuth e de usuário do GLPI nesse arquivo.
Não inclua valores reais de chaves, senhas ou tokens em documentação ou no
controle de versão.

## Arquivos principais

- [`backend/app/ai_service.py`](../backend/app/ai_service.py): agente
  LangChain, seleção do provedor, ferramentas de chamados e artigos e logs de
  falha.
- [`backend/app/glpi_client.py`](../backend/app/glpi_client.py): comunicação
  HTTP/OAuth com o GLPI, paginação e operações de leitura e criação.
- [`backend/app/main.py`](../backend/app/main.py): rotas FastAPI autenticadas
  para chat, categorias e chamados.
- [`frontend/src/App.jsx`](../frontend/src/App.jsx): interface do chat e
  formulário de abertura manual.
- [`backend/tests/test_ai.py`](../backend/tests/test_ai.py) e
  [`backend/tests/test_glpi_client.py`](../backend/tests/test_glpi_client.py):
  testes das ferramentas, paginação, conversão HTML, configuração e
  integração GLPI.
- [`glpi.http`](../glpi.http): exemplos de chamadas à API do laboratório GLPI,
  incluindo os endpoints da base de conhecimento.

## Validação realizada

- Os 52 testes do backend passaram, incluindo validação de citações e fallback
  para o técnico responsável.
- A sintaxe dos arquivos Python alterados foi validada.
- A integração de leitura percorreu os 301 chamados e os 40 artigos
  disponíveis no GLPI local.
- A busca de artigos no GLPI local encontrou correspondências e entregou
  conteúdo sem tags HTML.
- Testes automatizados verificam a correspondência `e-mail`/`email`, uma
  variação de digitação, citações da descrição e revisão do catálogo em lotes.
- Os adapters Gemini e Ollama foram configurados localmente; não foi feita uma
  chamada real a esses provedores.

## Limites atuais

- A busca de artigos é textual e depende dos termos usados na pergunta.
- O acesso aos artigos depende das permissões da conta GLPI configurada.
- A IA não executa operações de escrita; chamados continuam sendo criados pelo
  formulário manual.
- Uma falha real no Gemini ainda precisa ser diagnosticada pelo status e tipo
  registrados no terminal do backend. A correção do cabeçalho GET resolveu o
  erro HTTP 400 reproduzido na consulta ao GLPI, mas não confirma a causa de
  falhas independentes do provedor.
