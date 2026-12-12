import os
import subprocess
from pathlib import Path

import modal


image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install(
        "libmagic1",
        "poppler-utils",
        "tesseract-ocr",
        "tesseract-ocr-kor",
        "libreoffice",
        "pandoc",
        "libgl1",
        "libglib2.0-0",
        "openssh-client",
    )
    .pip_install(
        "torch",
        "torchvision",
        index_url="https://download.pytorch.org/whl/cpu",
    )
    .pip_install(
        "fastapi==0.165.0",
        "python-multipart==0.0.34",
        "langchain-unstructured==1.0.1",
        "unstructured[all-docs]==0.18.32",
        "langchain-text-splitters==1.1.3",
        "langchain-huggingface==1.2.3",
        "sentence-transformers==6.3.0",

        # 신규 DB 및 LLM 라이브러리
        "psycopg[binary]==3.3.9",
        "pgvector==0.5.1",
        "python-dotenv==1.2.4",
        "langchain-openai==1.8.8",
        "openai==3.66.0",
        "pydantic==2.14.3",
    )
    .run_commands(
        "python -c 'import torch; import torchvision; "
        "from sentence_transformers import SentenceTransformer'"
    )
    .env({"NLTK_DATA": "/opt/nltk_data"})
    .run_commands(
        "python -m nltk.downloader -d /opt/nltk_data "
        "punkt_tab averaged_perceptron_tagger_eng"
    )
    .add_local_python_source(
        "api",
        "service",
        "schema",
        "database",
        "repository",
        "model",
        "prompt",
    )
)

app = modal.App("capstone-ai")


def start_ssh_tunnel():
    ssh_dir = Path.home() / ".ssh"
    ssh_dir.mkdir(mode=0o700, exist_ok=True)

    key_path = ssh_dir / "capstone_modal"
    key_path.write_text(os.environ["SSH_PRIVATE_KEY"])
    key_path.chmod(0o600)

    known_hosts = ssh_dir / "known_hosts"
    known_hosts.write_text(os.environ["SSH_KNOWN_HOSTS"])
    known_hosts.chmod(0o600)

    local_port = os.environ["DB_PORT"]
    remote_host = os.environ["REMOTE_DB_HOST"]
    remote_port = os.environ["REMOTE_DB_PORT"]

    subprocess.run(
        [
            "ssh",
            "-f",
            "-N",
            "-i", str(key_path),
            "-p", os.environ["SSH_PORT"],
            "-o", "IdentitiesOnly=yes",
            "-o", "BatchMode=yes",
            "-o", "StrictHostKeyChecking=yes",
            "-o", f"UserKnownHostsFile={known_hosts}",
            "-o", "ExitOnForwardFailure=yes",
            "-o", "ConnectTimeout=15",
            "-o", "ServerAliveInterval=30",
            "-o", "ServerAliveCountMax=3",
            "-L",
            f"127.0.0.1:{local_port}:{remote_host}:{remote_port}",
            f'{os.environ["SSH_USER"]}@{os.environ["SSH_HOST"]}',
        ],
        check=True,
        timeout=30,
    )

    os.environ["DB_HOST"] = "127.0.0.1"

    print("[SSH] Tunnel connected")


@app.function(
    image=image,
    secrets=[
        modal.Secret.from_name("capstone-ai-env"),
        modal.Secret.from_name("capstone-ai-ssh"),
    ],
    cpu=2.0,
    memory=4096,
    timeout=1200,
    min_containers=0,
    max_containers=1,
    scaledown_window=60,
)
@modal.asgi_app(requires_proxy_auth=True)
def fastapi_app():
    start_ssh_tunnel()

    from database.connection import get_connection

    with get_connection() as conn:
        result = conn.execute("SELECT 1").fetchone()
        assert result == (1,)

    print("[DB] PostgreSQL connected")

    from api.upload import app as web_app

    return web_app