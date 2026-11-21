
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field


# Carrega as variáveis do arquivo .env
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


from backend.app.database import init_db, get_connection
from backend.app.auth import router as auth_router
from backend.app.security import verify_access_token
from backend.app.glpi_client import (
    list_tickets as list_glpi_tickets,
    list_categories as list_glpi_categories,
    create_ticket as create_glpi_ticket,
    GLPIError,
)
from backend.app.ai_service import (
    AIConfigurationError,
    AIProviderError,
    answer_message,
)


# Inicializa o banco de dados
init_db()


# Cria a aplicação FastAPI
app = FastAPI(
    title="GLPILoto API",
    description="API do sistema GLPILoto desenvolvida em Python",
    version="1.0.0"
)


# Configuração CORS para o frontend React
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Registra as rotas de autenticação
app.include_router(auth_router)


# Rota principal
@app.get("/")
def home():
    return {
        "message": "API do GLPILoto funcionando em Python!"
    }


# Consulta os chamados armazenados no SQLite
@app.get("/api/tickets")
def list_tickets():
    connection = get_connection()

    try:
        tickets = connection.execute("""
            SELECT * FROM tickets
            ORDER BY created_at DESC
        """).fetchall()

        return [dict(ticket) for ticket in tickets]

    finally:
        connection.close()


# Configuração da autenticação por token JWT
bearer_scheme = HTTPBearer(auto_error=False)


class TicketRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=10000)
    category_id: int = Field(gt=0)
    urgency: Literal["Baixa", "Média", "Alta"]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class AIChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10)


def require_auth(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        bearer_scheme
    )
):
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Token de autenticação não informado."
        )

    user = verify_access_token(credentials.credentials)

    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Token inválido ou expirado."
        )

    return user


# Rota protegida para consultar chamados no GLPI
@app.get("/api/glpi/tickets", tags=["GLPI"])
async def get_glpi_tickets(
    start: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    user: dict = Depends(require_auth)
):
    try:
        result = await list_glpi_tickets(
            start=start,
            limit=limit
        )

        return {
            "tickets": result["data"],
            "contentRange": result["contentRange"]
        }

    except GLPIError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error)
        )


@app.get("/api/glpi/categories", tags=["GLPI"])
async def get_glpi_categories(
    user: dict = Depends(require_auth)
):
    try:
        return {"categories": await list_glpi_categories()}
    except GLPIError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error)
        )


@app.post("/api/glpi/tickets", status_code=201, tags=["GLPI"])
async def post_glpi_ticket(
    ticket: TicketRequest,
    user: dict = Depends(require_auth)
):
    title = ticket.title.strip()
    description = ticket.description.strip()

    if not title or not description:
        raise HTTPException(
            status_code=422,
            detail="Informe o título e a descrição do chamado."
        )

    urgency_values = {
        "Baixa": 2,
        "Média": 3,
        "Alta": 4,
    }

    try:
        result = await create_glpi_ticket(
            name=title,
            content=(
                f"{description}\n\n"
                f"Solicitante: {user.get('username', 'Usuário local')}"
            ),
            category_id=ticket.category_id,
            urgency=urgency_values[ticket.urgency],
        )
    except GLPIError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error)
        )

    return {"ticket": result["data"]}


@app.post("/api/ai/chat", tags=["IA"])
async def chat_with_ai(
    request: AIChatRequest,
    user: dict = Depends(require_auth)
):
    message = request.message.strip()
    if not message:
        raise HTTPException(
            status_code=422,
            detail="Informe uma mensagem para o assistente."
        )

    try:
        response = await answer_message(
            message,
            history=request.history,
        )
    except AIConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error))
    except AIProviderError as error:
        raise HTTPException(status_code=502, detail=str(error))
    except GLPIError as error:
        raise HTTPException(status_code=502, detail=str(error))

    return {"response": response}
