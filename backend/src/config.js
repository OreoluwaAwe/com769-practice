function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

module.exports = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1h",
  cosmosConnectionString: required("COSMOS_CONNECTION_STRING"),
  cosmosDatabase: process.env.COSMOS_DATABASE || "videoapp",
};