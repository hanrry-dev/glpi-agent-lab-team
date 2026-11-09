
import sqlite3

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from backend.app.database import get_connection
from backend.app.security import (
    hash_password,
    verify_password,
    create_access_token
)


# Define os campos que o Swagger deve mostrar
class UserCredentials(BaseModel):
    username: str
    password: str


router = APIRouter(prefix="/api/auth", tags=["Autenticação"])


# Rota de cadastro
@router.post("/register")
async def register(data: UserCredentials):
    username = data.username
    password = data.password

    if (
        len(username.strip()) < 3
        or len(password) < 8
    ):
        return JSONResponse(
            status_code=400,
            content={
                "error": "Informe um usuário com pelo menos 3 caracteres e uma senha com pelo menos 8 caracteres."
            }
        )

    username = username.strip()
    connection = get_connection()

    try:
        password_hash = hash_password(password)

        cursor = connection.execute(
            """
            INSERT INTO users (username, password_hash)
            VALUES (?, ?)
            """,
            (username, password_hash)
        )

        connection.commit()

        return JSONResponse(
            status_code=201,
            content={
                "message": "Usuário cadastrado com sucesso!",
                "user": {
                    "id": cursor.lastrowid,
                    "username": username
                }
            }
        )

    except sqlite3.IntegrityError:
        return JSONResponse(
            status_code=409,
            content={"error": "Esse usuário já está cadastrado."}
        )

    finally:
        connection.close()


# Rota de login
@router.post("/login")
async def login(data: UserCredentials):
    username = data.username
    password = data.password

    connection = get_connection()

    try:
        user = connection.execute(
            "SELECT * FROM users WHERE username = ?",
            (username.strip(),)
        ).fetchone()

        if not user or not verify_password(
            password,
            user["password_hash"]
        ):
            return JSONResponse(
                status_code=401,
                content={"error": "Usuário ou senha inválidos."}
            )

        token = create_access_token(
            user["id"],
            user["username"]
        )

        return {
            "message": "Login realizado com sucesso!",
            "token": token,
            "user": {
                "id": user["id"],
                "username": user["username"]
            }
        }

    finally:
        connection.close()
