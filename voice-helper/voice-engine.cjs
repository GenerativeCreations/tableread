// SPDX-License-Identifier: GPL-3.0-or-later
// Builds the natural voices' engine (voice/worker.mjs) into one folder that needs no node_modules:
//
//   bin/worker-native.mjs   the worker, on the runtime built for this kind of computer
//   bin/worker-wasm.mjs     the same worker on WebAssembly, if that one can't be loaded
//   bin/napi-v3/<os>/<cpu>  that runtime, for the computers TableRead is made for
//   voices/, model/         the voices and the model's own settings (the model itself is downloaded)
//
// app-prep.cjs builds it into the packaged server; after-pack.cjs drops the other computers' runtimes.
// For a dev server: `npm run voice:engine`.
const fs = require("fs");
const path = require("path");
const { build } = require("esbuild");

const root = path.join(__dirname, "..");
const pkg = (name, ...rest) => path.join(root, "node_modules", name, ...rest);
const SHIPPED = ["darwin/arm64", "win32/x64"];

exports.buildVoiceEngine = async function buildVoiceEngine(dest) {
  const bin = path.join(dest, "bin");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.join(dest, "voices"), { recursive: true });

  // Transformers.js asks for sharp, to read pictures. Nothing here has any.
  const nothing = { name: "nothing", setup(b) {
    b.onResolve({ filter: /^sharp$/ }, () => ({ path: "sharp", namespace: "nothing" }));
    b.onLoad({ filter: /.*/, namespace: "nothing" }, () => ({ contents: "export default {}" }));
  } };
  // The native runtime's file is looked up beside the worker when it starts, so it is not bundled.
  const beside = { name: "beside", setup(b) {
    b.onLoad({ filter: /onnxruntime-node[\\/]dist[\\/]binding\.js$/ }, ({ path: file }) => {
      const code = fs.readFileSync(file, "utf8");
      const out = code.replace("require(`../bin/", "__besideWorker(`./");
      if (out === code) throw new Error("[voice-engine] onnxruntime-node loads its runtime another way now");
      return { contents: out };
    });
  } };
  const shared = {
    entryPoints: [path.join(root, "voice", "worker.mjs")],
    bundle: true, minify: true, platform: "node", format: "esm", target: "node22", logLevel: "error",
    plugins: [nothing, beside],
    banner: { js: "import{createRequire as __require}from'node:module';const require=__require(import.meta.url),__besideWorker=require;" },
  };
  await build({ ...shared, outfile: path.join(bin, "worker-native.mjs") });
  await build({ ...shared, outfile: path.join(bin, "worker-wasm.mjs"), alias: { "onnxruntime-node": pkg("onnxruntime-web", "dist", "ort.node.min.mjs") } });

  for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) fs.copyFileSync(pkg("onnxruntime-web", "dist", f), path.join(bin, f));
  for (const target of new Set([...SHIPPED, `${process.platform}/${process.arch}`])) {
    const from = pkg("onnxruntime-node", "bin", "napi-v3", target);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(bin, "napi-v3", target), { recursive: true });
    else if (SHIPPED.includes(target)) throw new Error(`[voice-engine] onnxruntime-node has no runtime for ${target}`);
  }
  // Only the voices the app offers (src/lib/voices/catalog.ts): American and British English.
  for (const f of fs.readdirSync(pkg("kokoro-js", "voices"))) {
    if (/^[ab][fm]_\w+\.bin$/.test(f)) fs.copyFileSync(pkg("kokoro-js", "voices", f), path.join(dest, "voices", f));
  }
  fs.cpSync(path.join(root, "voice", "model"), path.join(dest, "model"), { recursive: true });
  for (const f of ["NOTICES.md", "GPL-3.0.txt"]) fs.copyFileSync(path.join(root, "voice", f), path.join(dest, f));
  console.log(`[voice-engine] built -> ${dest}`);
};

/** Leaves only one computer's runtime in a built engine. */
exports.keepRuntime = function keepRuntime(engine, platform, arch) {
  const all = path.join(engine, "bin", "napi-v3");
  if (!fs.existsSync(path.join(all, platform, arch))) throw new Error(`[voice-engine] no runtime for ${platform}/${arch} in ${all}`);
  for (const p of fs.readdirSync(all)) {
    for (const a of fs.readdirSync(path.join(all, p))) if (p !== platform || a !== arch) fs.rmSync(path.join(all, p, a), { recursive: true });
    if (p !== platform) fs.rmdirSync(path.join(all, p));
  }
};

if (require.main === module) {
  exports.buildVoiceEngine(path.join(root, "voice-engine")).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
