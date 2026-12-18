# KHAYT Backend — صورة إنتاج خفيفة متعددة المراحل
FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
# طبقة التخزين المؤقت للاعتماديات
RUN mkdir -p src && echo "fn main() {}" > src/main.rs && \
    cargo build --release 2>/dev/null || true
COPY src ./src
COPY migrations ./migrations
RUN touch src/main.rs && cargo build --release

FROM debian:bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/target/release/khayt-backend /app/khayt-backend
COPY --from=builder /app/migrations /app/migrations
ENV BIND_ADDR=0.0.0.0:3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD apt-get install -y curl >/dev/null 2>&1 || wget -qO- http://localhost:3000/health || exit 1
CMD ["/app/khayt-backend"]
