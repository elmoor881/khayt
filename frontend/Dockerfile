# Frontend (Next.js 16 standalone) — production image
FROM node:24-slim AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY . .
# متغيرات البناء العامة — NEXT_PUBLIC_DEMO_MODE=1 تظهر حسابات العرض في الواجهة (اتركها فارغة للإنتاج)
ARG NEXT_PUBLIC_API_URL=
ARG NEXT_PUBLIC_SITE_URL=
ARG NEXT_PUBLIC_DEMO_MODE=
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV NEXT_PUBLIC_DEMO_MODE=${NEXT_PUBLIC_DEMO_MODE}
RUN npm run build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
EXPOSE 10000
# Render injects PORT at runtime; force Next standalone to bind on all interfaces.
CMD ["sh", "-c", "export HOSTNAME=0.0.0.0; export PORT=${PORT:-10000}; exec node server.js"]
