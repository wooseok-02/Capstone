import os
from functools import lru_cache

from dotenv import load_dotenv
from langchain_openai import ChatOpenAI

from schema.relation import RelationAnalysisResult


load_dotenv()


@lru_cache(maxsize=1)
def get_relation_model():
    llm = ChatOpenAI(
        model=os.getenv("LLM_MODEL", "gpt-4.1-mini"),
        temperature=0,
        timeout=float(os.getenv("LLM_TIMEOUT", "20")),
        max_retries=0,
    )

    return llm.with_structured_output(
        RelationAnalysisResult,
        method="json_schema",
        strict=True,
    )