# Docker do GLPILoto

Este documento explica como as imagens do GLPILoto são construídas, como os
containers se comunicam e como iniciar ou ajustar o ambiente local. A
orquestração reaproveita o GLPI e o MariaDB definidos em
[`lab/docker-compose.yml`](../lab/docker-compose.yml).

## Visão geral

O Compose cria uma rede privada para os serviços. Os containers usam os nomes
dos serviços para se comunicar; o navegador, que está fora dessa rede, usa as
portas publicadas no host.

| Serviço | Construção | Porta no host | Responsabilidade |
|---|---|---:|---|
| `db` | Imagem MariaDB do Compose do lab | Não publicada | Banco do GLPI |
| `glpi` | [`lab/Dockerfile`](../lab/Dockerfile) | 8080 | GLPI e API REST |
| `ollama` | Imagem oficial Ollama fixada por digest | Não publicada | Servidor de inferência local |
| `ollama-model-init` | Mesma imagem Ollama | Não publicada | Baixa `llama3.2` no volume compartilhado |
| `backend` | [`backend/Dockerfile`](../backend/Dockerfile) | 3000 | API FastAPI, autenticação e acesso ao GLPI |
| `frontend` | [`frontend/Dockerfile`](../frontend/Dockerfile) | 5174 | Aplicação React estática servida pelo Nginx |

O frontend chama `http://localhost:3000` porque as requisições são feitas pelo
navegador no host. Já o backend chama o GLPI por `http://glpi`, que é o nome do
serviço dentro da rede Docker. `localhost` dentro de um container apontaria
para o próprio container, não para outro serviço. Para a inferência local, o
backend chama `http://ollama:11434`, também pelo DNS interno; a porta do Ollama
não é publicada no host.

## Construção da imagem do backend

O arquivo [`backend/Dockerfile`](../backend/Dockerfile) cria a imagem de
execução da API:

1. `FROM python:3.12-slim` escolhe Python 3.12 em uma imagem Debian enxuta.
2. `PYTHONDONTWRITEBYTECODE` evita arquivos `.pyc`; `PYTHONUNBUFFERED` envia os
   logs imediatamente para a saída do container, facilitando sua leitura com
   `docker compose logs`.
3. `WORKDIR /app` define o diretório de trabalho.
4. `requirements.txt` é copiado e instalado antes do código. Assim, alterações
   apenas no código podem reutilizar a camada de dependências em builds
   seguintes.
5. O diretório `app` é copiado para `/app/backend/app`. Essa estrutura mantém
   o caminho de importação `backend.app.main`, usado pelo comando do Uvicorn.
6. A imagem cria o usuário sem privilégios `appuser` e o diretório `/data`,
   atribuindo a ele a propriedade dos arquivos da aplicação e do diretório
   persistente. O processo não roda como `root`.
7. `EXPOSE 3000` documenta a porta da API dentro do container; a publicação da
   porta para o host é configurada no Compose.
8. `CMD` inicia Uvicorn escutando em `0.0.0.0:3000`, necessário para aceitar
   conexões vindas de outros containers e do host.

O arquivo [`backend/.dockerignore`](../backend/.dockerignore) exclui do
contexto de build os `.env`, bancos SQLite, ambientes virtuais, caches e testes.
As credenciais não são copiadas para a imagem.

### Configuração e banco SQLite

O Compose monta `backend/.env` como somente leitura em
`/app/backend/.env`. O backend carrega esse arquivo na inicialização; ele deve
existir antes de iniciar os containers. O Compose também fornece
`GLPI_BASE_URL=http://glpi` e `GLPILOTO_DB_PATH=/data/glpiloto.db` ao backend.
Esses valores de ambiente têm precedência sobre os valores do arquivo `.env`.

O banco SQLite é escrito em `/data/glpiloto.db`, dentro do volume nomeado
`glpiloto-data`. Fora do Docker, se `GLPILOTO_DB_PATH` não for informado, o
backend continua usando seu caminho local padrão. Isso mantém o comportamento
existente no desenvolvimento sem perder os dados ao recriar o container.

### Chave da API de IA

Para usar Gemini, configure no arquivo local `backend/.env`:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=sua_chave
GEMINI_MODEL=gemini-3.6-flash
```

O Compose monta esse arquivo em modo somente leitura no container do backend.
O FastAPI carrega as variáveis na inicialização e o serviço LangChain lê a
chave para criar o cliente Gemini. A chave não é necessária no frontend, no
`VITE_API_URL`, nem nos Dockerfiles. Não a adicione ao `docker-compose.yml`, à
imagem ou ao Git; o `.dockerignore` impede que o arquivo `.env` entre no
contexto de build. O navegador conversa com o backend, e só o backend usa a
chave para chamar o provedor. Com Gemini, as mensagens processadas pela IA são
enviadas ao serviço do Google.

Se a chave estiver ausente ou vazia enquanto `AI_PROVIDER=gemini`, o backend
gera um erro de configuração ao atender uma solicitação de IA, retornado pela
API como HTTP 503. As demais rotas não precisam da chave Gemini.

Para trocar a configuração, edite `backend/.env` e reinicie somente o backend:

```bash
docker compose restart backend
```

Não é necessário reconstruir as imagens para alterar `GEMINI_API_KEY`,
`AI_PROVIDER` ou `GEMINI_MODEL`: o arquivo é montado em runtime e relido ao
iniciar o processo. Se o stack estiver parado, o próximo `docker compose up`
carregará o arquivo atualizado.

### Usar Ollama

O Compose inclui o servidor Ollama e o serviço de inicialização do modelo
`llama3.2`, a variante padrão de texto (3B, aproximadamente 2 GB), não
`llama3.2-vision`. O serviço de inicialização executa `ollama pull llama3.2`
após o servidor ficar saudável e termina quando o download termina. Os dois
serviços compartilham o volume `ollama-data`; assim, os pesos são reutilizados
nas próximas inicializações. O primeiro `docker compose up` precisa de acesso
à internet e espaço em disco para baixar tanto a imagem do Ollama quanto os
pesos do modelo (aproximadamente 2 GB). O download acontece mesmo que o
provedor ativo seja Gemini, pois o Compose prepara o modelo em todas as
inicializações.

Para fazer as conversas usarem esse modelo, selecione Ollama em
`backend/.env`:

```env
AI_PROVIDER=ollama
```

No container do backend, o Compose define `OLLAMA_MODEL=llama3.2` e
`OLLAMA_BASE_URL=http://ollama:11434`; não é necessário declarar esses dois
valores em `backend/.env`. `AI_PROVIDER` não é sobrescrito, então, se continuar
como `gemini`, a API seguirá usando Gemini, mas o modelo local ainda será
baixado e ocupará o volume. Com `ollama`, o Llama é o provedor principal. Se o
Ollama estiver inacessível, a solicitação expirar ou ele responder com HTTP
5xx, o backend tenta novamente com Gemini. Para esse failover,
`GEMINI_API_KEY` precisa estar configurada. A tentativa alternativa pode enviar
à API do Gemini a mensagem, o histórico e os resultados das consultas de
leitura ao GLPI. Erros HTTP 4xx, configuração incorreta ou saída estruturada
inválida não acionam o failover.

Após alterar `AI_PROVIDER`, reinicie o backend:

```bash
docker compose restart backend
```

O download é feito pelo serviço `ollama-model-init`; para consultar seu
resultado, use `docker compose logs ollama-model-init`. Para listar os modelos
armazenados, use `docker compose exec ollama ollama list`. Se executar o backend
fora do Compose e usar um Ollama instalado no host Windows com Docker Desktop,
configure `OLLAMA_BASE_URL=http://localhost:11434` para essa execução local.

## Construção da imagem do frontend

O arquivo [`frontend/Dockerfile`](../frontend/Dockerfile) usa duas etapas:

### Etapa `build`

1. `FROM node:22-alpine AS build` fornece Node.js e npm para compilar a
   aplicação.
2. O `package.json` e o `package-lock.json` são copiados primeiro. `npm ci`
   instala exatamente as dependências registradas no lockfile.
3. O restante do código é copiado e `npm run build` gera a aplicação
   otimizada no diretório `dist`.
4. `VITE_API_URL` é um argumento de build, definido pelo Compose como
   `http://localhost:3000`. O Vite incorpora esse valor nos arquivos
   JavaScript gerados; alterar a URL exige reconstruir a imagem do frontend.

### Etapa final

`FROM nginx:stable-alpine` inicia uma imagem nova, sem carregar Node, npm ou
dependências de desenvolvimento. O resultado de `dist` é copiado para o
diretório público do Nginx. Essa separação mantém a imagem de execução menor e
contém apenas o servidor estático e os arquivos compilados.

O [`frontend/nginx.conf`](../frontend/nginx.conf) serve os arquivos existentes
e, para caminhos da aplicação que não correspondam a um arquivo, devolve
`index.html`. Esse fallback permite que o React controle rotas da interface
sem receber erro 404 ao atualizar uma página.

O [`frontend/.dockerignore`](../frontend/.dockerignore) remove `node_modules`,
`dist`, `.env`, logs do npm e `.git` do contexto. As dependências são
reinstaladas no build; não se reutiliza `node_modules` do host.

## Como o Compose conecta os serviços

No [`lab/docker-compose.yml`](../lab/docker-compose.yml), os contextos são
relativos à pasta `lab/`:

- `.` constrói o GLPI usando `lab/Dockerfile` e a versão definida em
  `lab/.env` (ou o padrão do Compose).
- `../backend` constrói a API pelo `backend/Dockerfile`.
- `../frontend` constrói a interface pelo `frontend/Dockerfile`.

Todos os serviços entram na rede padrão criada pelo Compose. A ordem de
inicialização usa verificações de saúde:

1. `db` fica saudável após aceitar conexões e inicializar o MariaDB.
2. `glpi` aguarda `db` saudável e tem uma verificação HTTP local.
3. `ollama` fica saudável quando o comando `ollama list` consegue consultar a
   API do servidor.
4. `ollama-model-init` aguarda `ollama` saudável, baixa o modelo e conclui com
   sucesso.
5. `backend` aguarda `glpi` saudável e a conclusão do download; sua
   verificação consulta a rota raiz da API, sem autenticação.
6. `frontend` aguarda o backend ficar saudável.

Os volumes nomeados preservam os dados:

- `db-data`: arquivos do MariaDB.
- `glpi-files`: arquivos do GLPI.
- `glpiloto-data`: banco SQLite do GLPILoto.
- `ollama-data`: modelos baixados pelo Ollama.

O arquivo `lab/seed.sql` é montado como somente leitura no MariaDB e é usado
na inicialização do volume vazio. Os arquivos de configuração e chaves
específicos do GLPI são montados somente no container `glpi`; não fazem parte
dos contextos de build do backend ou frontend.

## Preparar e executar

1. Se ainda não existirem, copie `lab/.env.example` para `lab/.env` e
   `backend/.env.example` para `backend/.env`. Não sobrescreva arquivos locais
   já preenchidos.
2. Preencha `backend/.env` com as credenciais do GLPI e a configuração do
   provedor de IA. Para o laboratório local, consulte
   [`lab/oauth-client.md`](../lab/oauth-client.md). Use `#` para comentários
   no `.env`.
3. Execute a partir de `lab/`:

```bash
docker compose up --build
```

`--build` constrói ou atualiza as imagens antes de iniciar os containers. Para
construir sem iniciar, use `docker compose build`; para verificar a
configuração resolvida do Compose, use `docker compose config`.

Os endereços padrão são:

- Frontend: `http://localhost:5174`
- API: `http://localhost:3000`
- GLPI: `http://localhost:8080`

A porta 5174 do frontend evita conflito comum com o servidor de desenvolvimento
Vite, que usa 5173. Ambas as origens locais são permitidas pelo CORS do
backend. Se alterar a porta publicada do frontend, inclua a nova origem em
`allow_origins` no backend. Se alterar a porta publicada da API, atualize
`VITE_API_URL` no argumento de build do frontend e reconstrua sua imagem.

Para parar os containers sem apagar os dados, execute `docker compose down`.
`docker compose down -v` também remove os volumes nomeados e apaga os dados
persistidos do laboratório.

## Segurança e limitações

- `backend/.env` é um arquivo local, montado somente para leitura; não o
  adicione ao Git nem ao contexto das imagens.
- As credenciais e chaves fixas existentes em `lab/` destinam-se somente ao
  laboratório descartável. Não reutilize esse arranjo em produção.
- O servidor Ollama só fica acessível pela rede interna do Compose. O backend é
  o cliente do modelo; não é necessário expor a porta 11434 para o host.
- O Compose usa CPU por padrão. O tempo de resposta depende dos recursos da
  máquina e a configuração de GPU não está incluída.
- O Dockerfile do frontend incorpora `VITE_API_URL` no bundle público. Não
  coloque chaves, senhas ou tokens nessa variável.
- `docker compose down` mantém os volumes; `docker compose down -v` é
  destrutivo para os dados persistidos.
