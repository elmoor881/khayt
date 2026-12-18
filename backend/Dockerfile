# KHAYT Backend — صورة إنتاج خفيفة متعددة المراحل
# ملاحظة: أحدث تبعيات crate تتطلب Rust حديثاً — Cargo.lock مولّد ومثبّت بأداة 1.100
FROM rust:1.100-slim AS builder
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
# Render يمرر PORT (10000 افتراضياً) — نحترمه مع إمكانية التجاوز عبر BIND_ADDR
ENV BIND_ADDR=0.0.0.0:3000
EXPOSE 3000
CMD ["sh", "-c", "export BIND_ADDR=0.0.0.0:${PORT:-3000}; exec /app/khayt-backend"]
