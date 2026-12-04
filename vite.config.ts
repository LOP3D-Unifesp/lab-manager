import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");

  return {
    base: env.VITE_BASE_PATH || "/",
    // Commit curto do build (o workflow de deploy informa VITE_APP_COMMIT); fora dele, "dev".
    define: { __APP_COMMIT__: JSON.stringify((env.VITE_APP_COMMIT || "dev").slice(0, 7)) },
    plugins: [react()],
    resolve: {
      dedupe: ["react", "react-dom", "react-router", "react-router-dom"],
    },
  };
});
