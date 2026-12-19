FROM node:22-alpine AS builder
WORKDIR /app

ARG API_INTERNAL_URL=http://api:4000
ARG AI_INTERNAL_URL=http://ai-service:8000
ENV API_INTERNAL_URL=$API_INTERNAL_URL \
    AI_INTERNAL_URL=$AI_INTERNAL_URL \
    NEXT_PUBLIC_API_BASE_URL=/api/v1 \
    NEXT_PUBLIC_AI_BASE_URL=/ai

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json apps/web/tsconfig.json ./apps/web/

RUN npm ci --workspace=@enterprisex/shared --workspace=@enterprisex/web --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/web ./apps/web

RUN npm run build -w @enterprisex/shared
RUN npm run build -w @enterprisex/web

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static

EXPOSE 3000
CMD ["node", "apps/web/server.js"]
