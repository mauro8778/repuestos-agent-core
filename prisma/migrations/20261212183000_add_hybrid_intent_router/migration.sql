CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE "tenants"
  ADD COLUMN "address" TEXT NOT NULL DEFAULT 'Av. Mitre 1450, GBA (Mostrador y Retiros)',
  ADD COLUMN "payment_methods" TEXT NOT NULL DEFAULT 'Efectivo, transferencia bancaria (alias), Mercado Pago, débito y crédito (3 y 6 cuotas).',
  ADD COLUMN "shipping_info" TEXT NOT NULL DEFAULT 'Retiro inmediato por mostrador, envíos en el día por moto en CABA/GBA y despachos a todo el país por Via Cargo, Andreani o Correo Argentino.';

CREATE TABLE "quick_intent_examples" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT,
  "intent" TEXT NOT NULL,
  "phrase" TEXT NOT NULL,
  "embedding" vector(768),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "quick_intent_examples_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "quick_intent_examples_intent_phrase_key" ON "quick_intent_examples"("intent", "phrase");
CREATE INDEX "quick_intent_examples_intent_idx" ON "quick_intent_examples"("intent");
CREATE INDEX "idx_quick_intent_embedding_hnsw" ON "quick_intent_examples" USING hnsw ("embedding" vector_cosine_ops);

ALTER TABLE "quick_intent_examples"
  ADD CONSTRAINT "quick_intent_examples_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
