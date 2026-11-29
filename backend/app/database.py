
import os
import sqlite3
from pathlib import Path

# Caminho do banco de dados SQLite
DB_PATH = Path(
    os.getenv("GLPILOTO_DB_PATH")
    or Path(__file__).resolve().parent.parent / "glpiloto.db"
)


def get_connection():
    """Cria uma conexão com o banco SQLite."""

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)

    # Permite acessar as colunas pelo nome
    connection.row_factory = sqlite3.Row

    # Ativa as chaves estrangeiras
    connection.execute("PRAGMA foreign_keys = ON")

    return connection


def init_db():
    """Cria as tabelas caso ainda não existam."""

    connection = get_connection()

    try:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT NOT NULL,
                urgency TEXT NOT NULL DEFAULT 'normal',
                status TEXT NOT NULL DEFAULT 'aberto',
                user_id INTEGER,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            );
        """)

        connection.commit()

        print("Banco de dados GLPILoto inicializado!")

    finally:
        connection.close()
