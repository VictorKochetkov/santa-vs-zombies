import {defineConfig} from "vite";

export default defineConfig({
  server:{proxy:{"/coop":{target:"ws://127.0.0.1:8080",ws:true}}},
});
