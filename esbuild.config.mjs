import esbuild from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import process from "node:process";

const prod = process.argv[2] === "production";

/** styles.css = the panel's own styles, plus one switched rule per element and property. */
async function buildStyles() {
  const out = await esbuild.build({
    entryPoints: ["src/css.ts"],
    bundle: true,
    write: false,
    format: "esm",
  });
  const url = "data:text/javascript;base64," + Buffer.from(out.outputFiles[0].contents).toString("base64");
  const { switchedRules } = await import(url);
  const panel = await readFile("src/panel.css", "utf8");
  await writeFile("styles.css", `${panel}\n/* Generated from src/elements.ts. Each rule applies only while its setting is in use. */\n${switchedRules()}\n`);
}

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules],
  format: "cjs",
  target: "es2021",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
  plugins: [{ name: "styles", setup: (build) => build.onEnd(buildStyles) }],
});

if (prod) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
