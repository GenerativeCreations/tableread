// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Kokoro-82M, in a process of its own. For TableRead.
 *
 * Of its own because a sentence costs seconds of processor time, ending the
 * process is the only clean way to stop it, and src/lib/voices/engine.ts says
 * why a thread won't do.
 *
 * scripts/voice-engine.cjs bundles this file twice: worker-native.mjs on the
 * runtime built for this kind of computer (the faster one), worker-wasm.mjs on
 * WebAssembly, for a computer that refuses to load the first.
 *
 * It never goes to the network: the model is downloaded and checked by the
 * server (src/lib/voices/engine.ts) before this starts.
 *
 *   { id, text, voice } → { id, ok: true, wav } | { id, ok: false, error }
 */
import { AutoTokenizer, env, StyleTextToSpeech2Model } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";

const settings = JSON.parse(process.argv[2]);
// The app went away, however it went.
process.on("disconnect", () => process.exit());

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = settings.models;
if (env.backends.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = settings.threads;
  // Left alone, Transformers.js asks a public web server for these files.
  env.backends.onnx.wasm.wasmPaths = new URL("./", import.meta.url).href;
}

/** To the server; if it is gone, so is the reason to be here. */
const tell = (message) => process.send(message, (e) => e && process.exit());

/** Samples in [-1, 1] as a 16-bit WAV. */
function wav(samples, rate) {
  // WebAssembly's first sample can be no number, and is silence. A whole line of
  // them is a failure, and is said to be one.
  let bad = 0;
  for (const s of samples) if (!Number.isFinite(s)) bad++;
  if (bad > samples.length / 100) throw new Error(`no sound came out (${bad} of ${samples.length} samples)`);
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write("RIFF", 0, "ascii");
  bytes.writeUInt32LE(36 + samples.length * 2, 4);
  bytes.write("WAVEfmt ", 8, "ascii");
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36, "ascii");
  bytes.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0;
    bytes.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return bytes;
}

// Full precision: at fp16, one short line in ten came out
// as nothing at all (5 of 48, and 0 of 48 here), and it was no faster.
// KokoroTTS.from_pretrained does the same, but passes no session options on.
// The runtime's threads otherwise keep the processor busy while they wait for
// each other: on a computer with other work that made a line a third slower.
const ready = Promise.all([
  StyleTextToSpeech2Model.from_pretrained(settings.model, {
    dtype: "fp32",
    device: "cpu",
    session_options: { extra: { session: { intra_op: { allow_spinning: "0" } } } },
  }),
  AutoTokenizer.from_pretrained(settings.model),
]).then(([model, tokenizer]) => new KokoroTTS(model, tokenizer));
ready.then(
  () => tell({ ready: true }),
  (e) => tell({ ready: false, error: String(e?.message ?? e) }),
);

process.on("message", async ({ id, text, voice }) => {
  try {
    const sound = await (await ready).generate(text, { voice });
    const made = new Uint8Array(wav(sound.audio, sound.sampling_rate));
    tell({ id, ok: true, wav: made });
  } catch (e) {
    tell({ id, ok: false, error: String(e?.message ?? e) });
  }
});
