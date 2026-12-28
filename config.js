import { join } from "node:path";

export function serverConfig(env) {
  const railway = Boolean(env.RAILWAY_ENVIRONMENT_ID);
  const production = railway || env.NODE_ENV === "production";
  const demo = !env.GOOGLE_CLIENT_ID;
  const HOST = railway ? "0.0.0.0" : env.HOST || "127.0.0.1";
  const externalUrl =
    env.PUBLIC_URL ||
    (env.RAILWAY_PUBLIC_DOMAIN
      ? "https://" + env.RAILWAY_PUBLIC_DOMAIN
      : env.RENDER_EXTERNAL_URL);
  const publicOrigin = externalUrl ? new URL(externalUrl).origin : null;
  if (demo && (HOST !== "127.0.0.1" || production))
    throw Error("Configure GOOGLE_CLIENT_ID antes de publicar.");
  if (production && !env.YOUTUBE_API_KEY)
    throw Error("Configure YOUTUBE_API_KEY.");
  if (publicOrigin && !publicOrigin.startsWith("https://"))
    throw Error("Use HTTPS em PUBLIC_URL.");
  if (production && !publicOrigin)
    throw Error(
      "Gere um domínio público no Railway ou configure PUBLIC_URL com HTTPS.",
    );
  if (railway && !env.RAILWAY_VOLUME_MOUNT_PATH)
    throw Error(
      "Anexe um volume ao serviço do Railway em /data para persistir o SQLite.",
    );
  const database = railway
    ? join(env.RAILWAY_VOLUME_MOUNT_PATH, "karaoke.db")
    : env.TEST_DB || (demo ? "demo.db" : env.DB_PATH || "karaoke.db");
  return {
    HOST,
    PORT: env.PORT || 3000,
    database,
    demo,
    publicOrigin,
    railway,
  };
}
