
import numpy as np

from database.connection import get_connection


def test_database_connection():
    with get_connection() as conn:
        row = conn.execute(
            "SELECT 1"
        ).fetchone()

        assert row[0] == 1


def test_pgvector_round_trip():
    vector = np.ones(
        384,
        dtype=np.float32,
    )

    with get_connection() as conn:
        row = conn.execute(
            "SELECT %s::vector",
            (vector,),
        ).fetchone()

        result = row[0].to_numpy()

        assert len(result) == 384
        assert np.allclose(result, vector)
