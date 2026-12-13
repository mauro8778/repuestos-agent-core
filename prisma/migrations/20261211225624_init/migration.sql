-- CreateEnum
CREATE TYPE "ConversationState" AS ENUM ('COLLECTING_VEHICLE', 'QUOTED', 'HUMAN_TAKEOVER');

-- CreateEnum
CREATE TYPE "SenderRole" AS ENUM ('CUSTOMER', 'BOT', 'SELLER', 'OWNER');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "business_name" TEXT NOT NULL,
    "evolution_instance" TEXT NOT NULL,
    "owner_phone" TEXT NOT NULL,
    "seller_notify_phone" TEXT NOT NULL,
    "excel_mapping" JSONB NOT NULL,
    "markup_multiplier" DECIMAL(6,3) NOT NULL DEFAULT 1.0,
    "show_prices" BOOLEAN NOT NULL DEFAULT true,
    "business_hours" TEXT NOT NULL DEFAULT 'Lun a Vie 8:30 a 18:30 | Sáb 8:30 a 13:00',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "raw_description" TEXT NOT NULL,
    "search_text" TEXT NOT NULL,
    "part_brand" TEXT,
    "base_price" DECIMAL(12,2) NOT NULL,
    "stock_qty" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "customer_name" TEXT,
    "state" "ConversationState" NOT NULL DEFAULT 'COLLECTING_VEHICLE',
    "vehicle_context" JSONB NOT NULL DEFAULT '{}',
    "paused_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "sender_role" "SenderRole" NOT NULL,
    "media_type" TEXT NOT NULL DEFAULT 'text',
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_evolution_instance_key" ON "tenants"("evolution_instance");

-- CreateIndex
CREATE INDEX "catalog_items_tenant_id_idx" ON "catalog_items"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_items_tenant_id_sku_key" ON "catalog_items"("tenant_id", "sku");

-- CreateIndex
CREATE INDEX "conversations_tenant_id_paused_until_idx" ON "conversations"("tenant_id", "paused_until");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_tenant_id_customer_phone_key" ON "conversations"("tenant_id", "customer_phone");

-- CreateIndex
CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
