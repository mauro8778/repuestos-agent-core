FROM node:20-alpine

WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci && npx prisma generate

COPY . .

RUN npm run build

ENV NODE_ENV=production
EXPOSE 4400

CMD ["sh", "-c", "npx prisma migrate deploy && (npx tsx prisma/seed-demo.ts || true) && node dist/src/main"]
