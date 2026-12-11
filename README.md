# Repuestos Agent Core — Agente IA Multi-Tenant para Casas de Repuestos

Motor backend en **NestJS + PostgreSQL (`pg_trgm`) + Redis/BullMQ + Gemini 2.5 Flash + ExcelJS + Evolution API** para automatizar la atención de WhatsApp en casas de repuestos y autopartes.

## Arranque Rápido en Local

1. Copiar variables de entorno y cargar `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Levantar PostgreSQL, Redis y Evolution API:
   ```bash
   docker compose up -d
   ```
3. Instalar dependencias, migrar la base y cargar el catálogo demo:
   ```bash
   npm install
   npx prisma migrate dev --name init
   npm run seed:demo
   ```
4. Iniciar el servidor en modo desarrollo:
   ```bash
   npm run start:dev
   ```

## Endpoints

- `GET /health`: Verifica que el servicio esté activo.
- `POST /webhook/evolution`: Recibe eventos `messages.upsert` de Evolution API (texto, audio `.ogg`, `fromMe` para pausa automática de 12h, y archivos `.xlsx` del dueño para actualizar precios).
