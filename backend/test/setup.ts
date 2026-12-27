process.env.NODE_ENV = "test";
process.env.PORT = "3000";
process.env.FRONTEND_URL = "http://localhost:3000";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/vaultsync-test";
process.env.JWT_SECRET = "unit-test-jwt-secret-not-for-production";
process.env.SECRET_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.GOOGLE_USER = "vaultsync-test@example.invalid";
process.env.MJ_APIKEY_PUBLIC = "test-mailjet-public-key";
process.env.MJ_APIKEY_PRIVATE = "test-mailjet-private-key";
