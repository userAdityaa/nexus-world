import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
	plugins: [react(), tailwindcss()],
	resolve: {
		alias: {
			"@": path.resolve(__dirname, "./src"),
		},
	},
	server: {
		port: 4200,
		host: true,
		proxy: {
			"/socket.io": {
				target: "http://localhost:3001",
				ws: true,
				changeOrigin: true,
			},
			"/music-search": {
				target: "http://localhost:3001",
				changeOrigin: true,
			},
		},
	},
});
