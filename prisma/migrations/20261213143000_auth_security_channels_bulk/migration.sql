CREATE SCHEMA IF NOT EXISTS evolution;

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'SELLER');

-- CreateEnum
CREATE TYPE "ChannelType" AS ENUM ('WHATSAPP', 'INSTAGRAM', 'FACEBOOK', 'SIMULATOR');

-- AlterTable: tenants
ALTER TABLE "tenants"
  ADD COLUMN "self_test_mode" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "connected_wa_phone" TEXT;

-- CreateTable: users
CREATE TABLE "users" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "full_name" TEXT NOT NULL,
  "role" "UserRole" NOT NULL DEFAULT 'SELLER',
  "whatsapp_phone" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "last_login_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_tenant_id_role_idx" ON "users"("tenant_id", "role");

-- CreateTable: social_channels
CREATE TABLE "social_channels" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "connected_by_user_id" TEXT,
  "platform" "ChannelType" NOT NULL,
  "account_identifier" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "auth_method" TEXT NOT NULL DEFAULT 'OAUTH_META',
  "encrypted_credentials" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CONNECTED',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "social_channels_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "social_channels_tenant_id_platform_account_identifier_key" ON "social_channels"("tenant_id", "platform", "account_identifier");
CREATE INDEX "social_channels_platform_account_identifier_idx" ON "social_channels"("platform", "account_identifier");

-- AlterTable: conversations
ALTER TABLE "conversations"
  ADD COLUMN "channel" "ChannelType" NOT NULL DEFAULT 'WHATSAPP',
  ADD COLUMN "assigned_seller_id" TEXT;

DROP INDEX IF EXISTS "conversations_tenant_id_customer_phone_key";
CREATE UNIQUE INDEX "conversations_tenant_id_channel_customer_phone_key" ON "conversations"("tenant_id", "channel", "customer_phone");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "social_channels" ADD CONSTRAINT "social_channels_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "social_channels" ADD CONSTRAINT "social_channels_connected_by_user_id_fkey" FOREIGN KEY ("connected_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_assigned_seller_id_fkey" FOREIGN KEY ("assigned_seller_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
