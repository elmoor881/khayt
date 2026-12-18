// إعدادات البيئة — كل الأسرار كمتغيرات بيئة فقط (القسم الثالث عشر)
#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub bind_addr: SocketAddr2,
    pub db_max_connections: u32,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let database_url = std::env::var("DATABASE_URL")
            .unwrap_or_else(|_| "postgres://khayt:khayt@localhost:5432/khayt".to_string());
        let bind_addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:3000".to_string());
        let db_max_connections = std::env::var("DB_MAX_CONNECTIONS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(10);
        Ok(Self {
            database_url,
            bind_addr: bind_addr.parse().map_err(|_| format!("BIND_ADDR غير صالح: {bind_addr}"))?,
            db_max_connections,
        })
    }
}

// اسم بديل مبسط لعنوان الربط
type SocketAddr2 = std::net::SocketAddr;
