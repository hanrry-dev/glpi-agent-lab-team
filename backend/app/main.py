
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel


# Carrega as variáveis do arquivo .env
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


from backend.app.database import init_db, get_connection
from backend.app.auth import router as auth_router
from backend.app.security import verify_access_token
from backend.app.glpi_client import (
    list_tickets as list_glpi_tickets,
    GLPIError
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
        "http://127.0.0.1:5173"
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


class TicketCreate(BaseModel):
    title: str
    description: str
    category: str
    urgency: str = "Média"


# Criação de chamado
@app.post("/api/tickets", status_code=201, tags=["Chamados"])
async def create_ticket(
    data: TicketCreate,
    user: dict = Depends(require_auth)
):
    title = data.title.strip()
    description = data.description.strip()
    category = data.category.strip()
    urgency = data.urgency.strip()

    if not title or not description:
        raise HTTPException(
            status_code=400,
            detail="Título e descrição são obrigatórios para abrir o chamado."
        )

    connection = get_connection()
    try:
        cursor = connection.execute(
            """
            INSERT INTO tickets (title, description, category, urgency, status, user_id)
            VALUES (?, ?, ?, ?, 'aberto', ?)
            """,
            (title, description, category, urgency, user.get("id"))
        )
        connection.commit()
        ticket_id = cursor.lastrowid

        return {
            "message": "Chamado aberto com sucesso!",
            "ticket": {
                "id": ticket_id,
                "title": title,
                "description": description,
                "category": category,
                "urgency": urgency,
                "status": "aberto",
                "user_id": user.get("id")
            }
        }
    finally:
        connection.close()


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
