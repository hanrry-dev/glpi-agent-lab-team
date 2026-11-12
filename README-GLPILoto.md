# GLPILoto — Integração com o GLPI

## Resumo

O GLPILoto é uma aplicação com frontend desenvolvido em React/Vite e backend em Python/FastAPI. O sistema permite autenticação de usuários, consulta de chamados locais e integração com a API REST do GLPI.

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
```

## Estrutura do backend

```text
backend/
├── app/
│   ├── __init__.py
│   ├── auth.py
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
```

Preencha os valores de acordo com o ambiente GLPI utilizado. Não compartilhe credenciais, tokens ou segredos no GitHub.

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

A rota `/api/glpi/tickets` exige autenticação JWT.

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
- A rota de consulta ao GLPI exige autenticação.
- As credenciais de integração são configuradas por variáveis de ambiente.
- Arquivos `.env`, bancos locais e ambientes virtuais não devem ser enviados ao repositório.

Antes de realizar commits, verifique:

```bash
git status
git diff --cached --check
```

## Limitações conhecidas

- A criação de chamados reais no GLPI ainda não foi implementada.
- A base de conhecimento e algumas funcionalidades de demonstração continuam sendo demonstrativas.
- A classificação dos chamados depende dos status retornados pelo ambiente GLPI.
- A integração deve ser configurada com credenciais e permissões válidas no GLPI.

## Estado desta entrega

O backend Python/FastAPI foi implementado e testado no ambiente de desenvolvimento.

Foram realizados testes de cadastro e autenticação de usuários, geração e validação de JWT, consulta de chamados do GLPI com paginação e comunicação com o frontend React.

A implementação está disponível na branch `refactor/backend-python-anttony` para revisão e integração com a branch principal.