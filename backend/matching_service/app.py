from contextlib import asynccontextmanager, contextmanager
from hashlib import sha256
from hmac import compare_digest
from os import environ
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException
from pgvector.psycopg import register_vector
import psycopg
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer


MODEL = "sentence-transformers/all-MiniLM-L6-v2"


@contextmanager
def database_connection():
    with psycopg.connect(app.state.database) as database:
        database.execute("SET LOCAL search_path TO campus_matching, extensions, public")
        yield database


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.secret = environ["MATCHING_SERVICE_TOKEN"]
    app.state.database = environ.get("MATCHING_DATABASE_URL") or environ["DATABASE_URL"]
    if len(app.state.secret) < 24:
        raise RuntimeError("Set a matching service token of at least 24 characters.")
    with database_connection() as database:
        database.execute("CREATE SCHEMA IF NOT EXISTS campus_matching")
        database.execute("CREATE EXTENSION IF NOT EXISTS vector")
        database.execute("""
            CREATE TABLE IF NOT EXISTS campus_matching.profile_embeddings (
              fingerprint TEXT PRIMARY KEY, embedding vector(384) NOT NULL,
              last_used TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """)
        database.execute("""
            CREATE TABLE IF NOT EXISTS campus_matching.opportunity_embeddings (
              fingerprint TEXT PRIMARY KEY, embedding vector(384) NOT NULL,
              last_used TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """)
        database.execute("""
            CREATE TABLE IF NOT EXISTS campus_matching.knowledge_embeddings (
              fingerprint TEXT PRIMARY KEY, embedding vector(384) NOT NULL,
              last_used TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """)
    app.state.model = SentenceTransformer(MODEL)
    yield


app = FastAPI(lifespan=lifespan)


class Candidate(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    profile: str = Field(min_length=1, max_length=2100)


class Search(BaseModel):
    query: str = Field(min_length=1, max_length=2300)
    candidates: list[Candidate] = Field(min_length=1, max_length=250)


class IndexProfile(BaseModel):
    profile: str = Field(min_length=1, max_length=2100)


def authorize(authorization: str):
    if not compare_digest(authorization.encode(), ("Bearer " + app.state.secret).encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")


def profile_key(profile: str):
    return sha256((MODEL + ":" + profile).encode()).hexdigest()


@app.post("/index", status_code=204)
def index(profile: IndexProfile, authorization: Annotated[str, Header()] = ""):
    authorize(authorization)
    fingerprint = profile_key(profile.profile)
    with database_connection() as database:
        register_vector(database)
        updated = database.execute(
            "UPDATE campus_matching.profile_embeddings SET last_used=now() WHERE fingerprint=%s", (fingerprint,)
        )
        if not updated.rowcount:
            vector = app.state.model.encode(profile.profile, normalize_embeddings=True)
            database.execute(
                "INSERT INTO campus_matching.profile_embeddings (fingerprint,embedding) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                (fingerprint, vector),
            )


@app.post("/rank")
def rank(search: Search, authorization: Annotated[str, Header()] = ""):
    authorize(authorization)
    return rank_embeddings(search, "profile_embeddings")


@app.post("/opportunities/rank")
def rank_opportunities(search: Search, authorization: Annotated[str, Header()] = ""):
    authorize(authorization)
    return rank_embeddings(search, "opportunity_embeddings")


@app.post("/community/rank")
def rank_community(search: Search, authorization: Annotated[str, Header()] = ""):
    authorize(authorization)
    return rank_embeddings(search, "knowledge_embeddings")


def rank_embeddings(search: Search, table_name: str):
    from psycopg import sql

    table = sql.Identifier("campus_matching", table_name)
    profiles = {
        profile_key(item.profile): item.profile
        for item in search.candidates
    }
    hashes = list(profiles)
    with database_connection() as database:
        register_vector(database)
        existing = {
            row[0] for row in database.execute(
                sql.SQL("SELECT fingerprint FROM {} WHERE fingerprint = ANY(%s)").format(table), (hashes,)
            )
        }
        missing = [key for key in hashes if key not in existing]
        vectors = app.state.model.encode(
            [search.query] + [profiles[key] for key in missing],
            normalize_embeddings=True,
        )
        if missing:
            with database.cursor() as cursor:
                cursor.executemany(
                    sql.SQL("INSERT INTO {} (fingerprint,embedding) VALUES (%s,%s) ON CONFLICT DO NOTHING").format(table),
                    zip(missing, vectors[1:], strict=True),
                )
        database.execute(sql.SQL("UPDATE {} SET last_used=now() WHERE fingerprint=ANY(%s)").format(table), (hashes,))
        scores = dict(database.execute(
            sql.SQL("SELECT fingerprint,1-(embedding <=> %s) FROM {} WHERE fingerprint=ANY(%s)").format(table),
            (vectors[0], hashes),
        ))
    return {"scores": {
        item.id: scores[profile_key(item.profile)]
        for item in search.candidates
    }}
