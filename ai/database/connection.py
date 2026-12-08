# DB 연결 관련 / 어떻게 생성 및 관리?
import os
from pathlib import Path
from contextlib import contextmanager

import psycopg
from dotenv import load_dotenv
from pgvector.psycopg import register_vector


BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")

# 현재는 env가 15432로 포트 잡음 -> SSH에서 5432로 포트 포워딩하기 때문에 지장없음
@contextmanager
def get_connection():
    with psycopg.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ["DB_PORT"]),
        dbname=os.environ["DB_NAME"],
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        connect_timeout=10,
    ) as conn:
        register_vector(conn)

        yield conn
