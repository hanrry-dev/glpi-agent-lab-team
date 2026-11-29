# GLPILoto — Integração com o GLPI

## Resumo

O GLPILoto é uma aplicação com frontend desenvolvido em React/Vite e backend em Python/FastAPI. O sistema permite autenticação de usuários, consulta de chamados locais e integração com a API REST do GLPI, incluindo pesquisa de artigos da base de conhecimento pelo assistente.

O backend Python é responsável pela autenticação, comunicação com o GLPI e disponibilização dos endpoints utilizados pelo frontend.

## Tecnologias

- React
- Vite
- Python
- FastAPI
- Uvicorn
- SQLite
- HTTPX
- API REST do GLPI
- LangChain com Gemini ou Ollama
- JWT para autenticação

## Arquitetura

```text
Frontend React + Vite
        |
        | Requisições HTTP com JWT
        v
Backend Python + FastAPI
        |
        +---- SQLite (usuários e chamados locais)
        |
        +---- API REST do GLPI
        |
        +---- Provedor de IA (AI_PROVIDER)
                 +---- Ollama (Llama 3.2, rede Docker)
                 +---- API Gemini (externa)
```

## Estrutura do backend

```text
backend/
├── app/
│   ├── __init__.py
│   ├── auth.py
│   ├── ai_service.py
│   ├── database.py
│   ├── glpi_client.py
│   ├── main.py
│   └── security.py
├── requirements.txt
├── .env.example
└── .env
```

## Configuração do ambiente

### 1. Pré-requisitos

- Python 3.10 ou superior
- Node.js e npm
- Git

### 2. Clonar o projeto

```bash
git clone <URL_DO_REPOSITORIO>
cd glpi-agent-lab-team
```

### 3. Configurar o backend

Crie e ative um ambiente virtual na raiz do projeto:

**Windows — Git Bash:**

```bash
python -m venv .venv
source .venv/Scripts/activate
```

Instale as dependências:

```bash
pip install -r backend/requirements.txt
```

Crie o arquivo `backend/.env` utilizando o `.env.example` como referência.

As variáveis necessárias são:

```env
JWT_SECRET=seu_segredo_jwt
GLPI_BASE_URL=http://localhost:8080
GLPI_CLIENT_ID=seu_client_id
GLPI_CLIENT_SECRET=seu_client_secret
GLPI_USERNAME=seu_usuario
GLPI_PASSWORD=sua_senha
GLPI_SCOPE=api
GLPI_TIMEOUT=15000
AI_PROVIDER=gemini
GEMINI_API_KEY=sua_chave_gemini
GEMINI_MODEL=gemini-3.6-flash
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2
```

Preencha os valores de acordo com o ambiente GLPI utilizado. Não compartilhe credenciais, tokens ou segredos no GitHub.

Para usar o Gemini, configure `AI_PROVIDER=gemini` e `GEMINI_API_KEY`. Para usar um modelo Llama servido localmente pelo Ollama, altere para `AI_PROVIDER=ollama`, instale o modelo configurado em `OLLAMA_MODEL` e mantenha `OLLAMA_BASE_URL` acessível pelo backend. Se o Ollama estiver inacessível, expirar ou retornar HTTP 5xx, o backend tenta o Gemini; nesse modo, configure também `GEMINI_API_KEY`. A tentativa alternativa pode enviar à API do Gemini a mensagem, o histórico e resultados de consultas de leitura ao GLPI. A troca de provedor não requer alterações no frontend.

### 4. Iniciar o backend

Na raiz do projeto, com o ambiente virtual ativado:

```bash
python -m uvicorn backend.app.main:app --reload --port 3000
```

A API ficará disponível em:

`http://127.0.0.1:3000`

A documentação interativa do FastAPI poderá ser acessada em:

`http://127.0.0.1:3000/docs`

### 5. Configurar e iniciar o frontend

Em outro terminal:

```bash
cd frontend
npm install
npm run dev
```

Acesse o endereço informado pelo Vite no terminal.

Certifique-se de que o frontend esteja configurado para se comunicar com o backend na porta 3000.

### Executar a aplicação com Docker

Pré-requisito: Docker Engine ou Docker Desktop com Docker Compose.

O Compose em `lab/` inicia o MariaDB, o GLPI, o backend e o frontend. A partir
da raiz do projeto, copie `lab/.env.example` para `lab/.env` e
`backend/.env.example` para `backend/.env`, sem sobrescrever arquivos `.env`
existentes. Configure as credenciais do GLPI e o provedor de IA em
`backend/.env`; para o laboratório, consulte `lab/oauth-client.md`. Use `#`
para comentários nesse arquivo. O backend o monta em modo somente leitura e o
carrega na inicialização; ele não é incorporado à imagem.

Execute a partir da pasta `lab`:

```bash
docker compose up --build
```

Endereços locais:

- Frontend: `http://localhost:5174`
- API: `http://localhost:3000`
- GLPI: `http://localhost:8080`

Dentro da rede Docker, o backend acessa o GLPI pelo nome de serviço `glpi`.
O banco SQLite do GLPILoto, o banco MariaDB e os arquivos do GLPI ficam em
volumes Docker. `docker compose down` preserva esses dados; para removê-los,
execute `docker compose down -v`.

O Compose também baixa o modelo de texto `llama3.2` e guarda seus arquivos no
volume `ollama-data`. Essa preparação ocorre mesmo se Gemini estiver selecionado
em `backend/.env`; para usar o modelo local, configure `AI_PROVIDER=ollama`.
O [guia detalhado de Docker](docs/docker.md) explica a instalação, os logs de
download, a persistência do modelo e a construção dos demais serviços.

## Endpoints disponíveis

### Autenticação

| Método | Endpoint | Descrição |
|---|---|---|
| POST | `/api/auth/register` | Cadastro de usuário |
| POST | `/api/auth/login` | Autenticação e geração de JWT |

### Chamados locais

| Método | Endpoint | Descrição |
|---|---|---|
| GET | `/api/tickets` | Consulta chamados armazenados no SQLite |

### Integração com GLPI

| Método | Endpoint | Descrição |
|---|---|---|
| GET | `/api/glpi/tickets` | Consulta chamados da API do GLPI |
| GET | `/api/glpi/categories` | Lista categorias disponíveis para abertura manual |
| POST | `/api/glpi/tickets` | Cria um chamado manual no GLPI |
| POST | `/api/ai/chat` | Consulta o assistente LangChain, que pode ler sessão, chamados e artigos de conhecimento |

As rotas GLPI e IA exigem autenticação JWT. O agente decide, com base na pergunta e no histórico recente, quando consultar os GETs do GLPI e quando buscar artigos: consultas objetivas sobre chamados podem usar GET, enquanto dúvidas sobre procedimentos internos devem priorizar a base de conhecimento. O backend não dispara uma busca de artigos automaticamente se o agente não escolher essa ferramenta. O catálogo paginado de artigos usa um cache em memória implementado em Python, sem Redis ou outro serviço externo: os dados ficam em variáveis do processo, expiram após 120 segundos verificados com `time.monotonic()`, e um `asyncio.Lock` evita buscas duplicadas concorrentes quando o cache expira. Cada worker mantém seu próprio cache e alterações nos artigos podem levar até 2 minutos para aparecer. Os logs informam `status=hit` ou `status=miss` e um identificador da mensagem, sem gravar o texto enviado. A busca lexical nos artigos normaliza acentos e `e-mail`/`email` e tolera pequenas variações de escrita; os candidatos incluem título, descrição e conteúdo. Respostas factuais precisam citar evidência verificável das consultas, e o backend valida fonte, ID e trecho antes de exibi-las. A IA pode sintetizar as fontes em linguagem natural, responder a saudações e pedir esclarecimentos; sem evidência interna para uma resposta factual ou procedimento, usa o fallback contextual para procurar o técnico responsável. Não usa busca na internet nem cria, altera ou cancela chamados; a abertura é feita pelo formulário manual.

Parâmetros de paginação:

- `start`: posição inicial da consulta (padrão: 0).
- `limit`: quantidade de chamados por página (padrão: 20, máximo: 100).

Exemplo:

```http
GET /api/glpi/tickets?start=0&limit=5
```

A resposta contém os chamados e o campo `contentRange`, utilizado para informar os dados de paginação.

## Banco de dados

O projeto utiliza SQLite para armazenar usuários e chamados locais.

O banco é inicializado automaticamente pelo backend, por meio do módulo `database.py`, e o arquivo `glpiloto.db` é criado localmente.

## Segurança

- As senhas dos usuários são armazenadas com hash bcrypt.
- A autenticação utiliza tokens JWT.
- As rotas de consulta, abertura de chamados e IA exigem autenticação.
- As credenciais do GLPI e do Gemini são configuradas por variáveis de ambiente no backend.
- As ferramentas disponíveis à IA são somente de leitura.
- Falhas de IA registram provedor, tipo de erro e status, sem gravar chaves, prompts ou chamados.
- Arquivos `.env`, bancos locais e ambientes virtuais não devem ser enviados ao repositório.

Antes de realizar commits, verifique:

```bash
git status
git diff --cached --check
```

## Limitações conhecidas

- A busca na base de conhecimento depende da disponibilidade e das permissões da API do GLPI.
- O usuário local é identificado no conteúdo do chamado; ainda não há vínculo com um usuário GLPI individual.
- A classificação dos chamados depende dos status retornados pelo ambiente GLPI.
- A integração deve ser configurada com credenciais e permissões válidas no GLPI.

## Estado desta entrega

O backend Python/FastAPI foi implementado e testado no ambiente de desenvolvimento.

Foram realizados testes de cadastro e autenticação de usuários, geração e validação de JWT, consulta de chamados do GLPI com paginação e comunicação com o frontend React.

A implementação está disponível na branch `refactor/backend-python-anttony` para revisão e integração com a branch principal.