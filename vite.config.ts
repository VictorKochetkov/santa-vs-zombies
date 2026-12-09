import { defineConfig, type Plugin } from "vite";

function inlineGameCode(): Plugin {
  return {
    name: "inline-game-code",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const html = bundle["index.html"];
        const chunks = Object.values(bundle).filter(file => file.type === "chunk");
        const styles = Object.values(bundle).filter(file => file.type === "asset" && file.fileName.endsWith(".css"));
        const [script] = chunks;
        const [css] = styles;
        if (html?.type !== "asset" || typeof html.source !== "string"
          || chunks.length !== 1 || !script.isEntry || script.imports.length || script.dynamicImports.length
          || styles.length !== 1 || typeof css.source !== "string") {
          this.error("Expected index.html, one bundled script and one stylesheet.");
        }

        const scriptTag = `<script type="module" crossorigin src="/${script.fileName}"></script>`;
        const styleTag = `<link rel="stylesheet" crossorigin href="/${css.fileName}">`;
        if (!html.source.includes(scriptTag) || !html.source.includes(styleTag)) {
          this.error("Could not find Vite's generated script and stylesheet tags in index.html.");
        }

        const scriptCode = script.code.replace(/<\/script/gi, "<\\/script");
        const styleCode = css.source.replace(/<\/style/gi, "<\\/style");
        html.source = html.source
          .replace(scriptTag, () => `<script type="module">\n${scriptCode}\n</script>`)
          .replace(styleTag, () => `<style>\n${styleCode}\n</style>`);
        delete bundle[script.fileName];
        delete bundle[css.fileName];
      },
    },
  };
}

export default defineConfig({
  plugins: [inlineGameCode()],
  build: {
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  server: { proxy: { "/coop": { target: "ws://127.0.0.1:8080", ws: true } } },
});
