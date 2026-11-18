-- ============================================================
-- MindVault AI — PostgreSQL + pgvector schema
-- Run this against your Postgres instance (Neon, Supabase, RDS or self-hosted - the pgvector extension is required)
-- Requires the pgvector extension.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------
-- users
-- Mirrors Firebase-authenticated users. Rows are created/upserted
-- on first authenticated request (see middleware/verifyFirebaseToken.js).
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firebase_uid  VARCHAR(128) UNIQUE NOT NULL,
    email         VARCHAR(255) UNIQUE NOT NULL,
    name          VARCHAR(255),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);

-- ----------------------------------------------------------------
-- documents
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS documents (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_name      VARCHAR(500) NOT NULL,
    file_url       TEXT NOT NULL,           -- object storage key/URL
    storage_key    TEXT NOT NULL,           -- key used to fetch/delete from storage
    file_type      VARCHAR(20) NOT NULL,    -- pdf | txt | docx (images added in stage 3)
    file_size      BIGINT NOT NULL,         -- bytes
    status         VARCHAR(20) NOT NULL DEFAULT 'uploading', -- uploading|processing|ready|failed
    error_message  TEXT,
    chunk_count    INTEGER NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC);

-- ----------------------------------------------------------------
-- document_chunks  (vector-indexed)
-- Dimensions must match EMBEDDING_DIMENSIONS in .env (768 for the
-- default Ollama embeddinggemma model). migrate.js substitutes
-- __EMBEDDING_DIM__ with that value and fixes older 1536-dim installs.
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS document_chunks (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chunk_text   TEXT NOT NULL,
    embedding    vector(__EMBEDDING_DIM__) NOT NULL,
    page_number  INTEGER,
    section      TEXT,
    chunk_index  INTEGER NOT NULL,
    token_count  INTEGER,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_user_id ON document_chunks(user_id);

-- HNSW index (pgvector >= 0.5): works well from the first row and needs
-- no training step, unlike IVFFlat.
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_cosine
    ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- Fix installs created with a different vector dimension (e.g. 1536).
-- Old vectors cannot be converted, so chunks are cleared and the affected
-- documents are flagged for re-processing.
DO $$
DECLARE cur_dim INTEGER;
BEGIN
    IF to_regclass('document_chunks') IS NOT NULL THEN
        SELECT atttypmod INTO cur_dim FROM pg_attribute
         WHERE attrelid = 'document_chunks'::regclass AND attname = 'embedding';
        IF cur_dim IS NOT NULL AND cur_dim <> __EMBEDDING_DIM__ THEN
            DROP INDEX IF EXISTS idx_chunks_embedding_cosine;
            DELETE FROM document_chunks;
            ALTER TABLE document_chunks ALTER COLUMN embedding TYPE vector(__EMBEDDING_DIM__);
            UPDATE documents SET status = 'failed', chunk_count = 0,
                   error_message = 'Embedding model changed. Please re-process this document.'
             WHERE status = 'ready';
            CREATE INDEX idx_chunks_embedding_cosine
                ON document_chunks USING hnsw (embedding vector_cosine_ops);
        END IF;
    END IF;
END $$;

-- Columns added for citations / multi-document chat on existing installs.
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS page_number INTEGER;
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS section TEXT;

-- ----------------------------------------------------------------
-- conversations
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       VARCHAR(255) NOT NULL DEFAULT 'New Conversation',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);

-- Documents selected for this conversation (multi-document chat).
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS document_ids UUID[] NOT NULL DEFAULT '{}';

-- ----------------------------------------------------------------
-- messages
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id  UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role             VARCHAR(20) NOT NULL, -- user | assistant
    content          TEXT NOT NULL,
    sources          JSONB DEFAULT '[]',   -- [{document_id, file_name, chunk_index, similarity}]
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);

-- ----------------------------------------------------------------
-- usage_logs
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usage_logs (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_type  VARCHAR(50) NOT NULL, -- chat | embedding | summarize | quiz | interview
    tokens_used   INTEGER DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON usage_logs(created_at DESC);

-- ----------------------------------------------------------------
-- updated_at trigger helper
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_documents_updated_at ON documents;
CREATE TRIGGER trg_documents_updated_at BEFORE UPDATE ON documents
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON conversations;
CREATE TRIGGER trg_conversations_updated_at BEFORE UPDATE ON conversations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ================================================================
-- Stage 3: categories, tags, OCR flags, versioning, AI edit proposals
-- ================================================================
ALTER TABLE documents ADD COLUMN IF NOT EXISTS category         VARCHAR(50) NOT NULL DEFAULT 'Other';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS current_version  INTEGER     NOT NULL DEFAULT 1;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS processing_stage VARCHAR(30);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS ocr_used         BOOLEAN     NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_documents_user_category ON documents(user_id, category);

CREATE TABLE IF NOT EXISTS document_tags (
    document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    tag          VARCHAR(40) NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_document_tags_tag ON document_tags(tag);

-- One row per version of a document's text. Version 1 is the original
-- extraction and is never modified or deleted by edits/restores.
CREATE TABLE IF NOT EXISTS document_versions (
    id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id          UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number       INTEGER NOT NULL,
    content_text         TEXT NOT NULL,
    source               VARCHAR(20) NOT NULL DEFAULT 'original', -- original | ai_edit | restore
    change_summary       TEXT,
    previous_version_id  UUID REFERENCES document_versions(id) ON DELETE SET NULL,
    created_by           UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (document_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON document_versions(document_id, version_number DESC);

-- AI-suggested changes waiting for the user to apply or cancel them.
CREATE TABLE IF NOT EXISTS document_edit_proposals (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    instruction     TEXT NOT NULL,
    base_version    INTEGER NOT NULL,
    changes         JSONB NOT NULL DEFAULT '[]',
    note            TEXT,
    status          VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending | applied | cancelled
    result_version  INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_edit_proposals_doc ON document_edit_proposals(document_id, created_at DESC);

-- Lets a chat message point at structured content (e.g. an edit preview).
ALTER TABLE messages ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}';

-- ================================================================
-- Stage 4/5: summaries, quizzes, flashcards, notifications, sharing,
--            roles and usage limits
-- ================================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'user'; -- user | admin

CREATE TABLE IF NOT EXISTS document_summaries (
    document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number  INTEGER NOT NULL,
    content         JSONB NOT NULL,   -- { short, keyPoints[], topics[], conclusions[], sampled }
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, version_number)
);

CREATE TABLE IF NOT EXISTS quizzes (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    title        VARCHAR(255) NOT NULL,
    difficulty   VARCHAR(10) NOT NULL,           -- easy | medium | hard
    questions    JSONB NOT NULL,                 -- [{ type, question, options?, answer, explanation }]
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_quizzes_user ON quizzes(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    quiz_id     UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    answers     JSONB NOT NULL,
    score       INTEGER NOT NULL,
    total       INTEGER NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz ON quiz_attempts(quiz_id, created_at DESC);

CREATE TABLE IF NOT EXISTS flashcard_sets (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    title        VARCHAR(255) NOT NULL,
    topic        VARCHAR(200),
    cards        JSONB NOT NULL,                 -- [{ front, back }]
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_flashcard_sets_user ON flashcard_sets(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        VARCHAR(40) NOT NULL,
    title       VARCHAR(200) NOT NULL,
    message     TEXT,
    link        VARCHAR(300),
    is_read     BOOLEAN NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- Documents stay private unless the owner shares them with a specific user.
CREATE TABLE IF NOT EXISTS document_shares (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    shared_with_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission      VARCHAR(10) NOT NULL DEFAULT 'view',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at      TIMESTAMPTZ,
    CHECK (owner_id <> shared_with_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_document_shares_active
    ON document_shares(document_id, shared_with_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_document_shares_recipient ON document_shares(shared_with_id) WHERE revoked_at IS NULL;

-- Per-user overrides of the default limits (NULL = use the default from .env).
CREATE TABLE IF NOT EXISTS user_limits (
    user_id                  UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    max_documents            INTEGER,
    max_storage_bytes        BIGINT,
    max_ai_requests_per_day  INTEGER,
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
