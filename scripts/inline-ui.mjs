import fs from "fs";
import path from "path";

const root = process.cwd();
const templatePath = path.join(root, "ui", "index.template.html");
const htmlPath = path.join(root, "ui", "index.html");
const cssPath = path.join(root, "ui", "styles.css");
const jsPath = path.join(root, "ui", "ui.js");

function inlineOnce() {
  const html = fs.readFileSync(templatePath, "utf8");
  const css = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, "utf8") : "";
  const js = fs.existsSync(jsPath) ? fs.readFileSync(jsPath, "utf8") : "";

  if (!html.includes("/*__INLINE_CSS__*/") || !html.includes("/*__INLINE_JS__*/")) {
    throw new Error("Inline placeholders missing in ui/index.template.html");
  }

  const out = html
    .replace("/*__INLINE_CSS__*/", css)
    .replace("/*__INLINE_JS__*/", js);

  fs.writeFileSync(htmlPath, out, "utf8");
  console.log("[inline-ui] updated ui/index.html");
}

const watch = process.argv.includes("--watch");
inlineOnce();

if (watch) {
  const debounced = (() => {
    let t;
    return () => {
      clearTimeout(t);
      t = setTimeout(inlineOnce, 100);
    };
  })();

  [templatePath, cssPath, jsPath].forEach((file) => {
    fs.watch(file, { persistent: true }, debounced);
  });
  console.log("[inline-ui] watching ui/index.template.html, ui/styles.css, ui/ui.js");
}
