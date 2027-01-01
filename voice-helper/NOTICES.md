# The natural voices: what is in them

TableRead's natural voices run on the reader's own computer. These parts make them, each under its own licence.

| Part | Made by | Licence |
|---|---|---|
| Kokoro-82M, the voice model and its voices ([model](https://huggingface.co/hexgrad/Kokoro-82M), [the build used here](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)) | hexgrad; ONNX build by onnx-community | Apache-2.0 |
| [kokoro-js](https://www.npmjs.com/package/kokoro-js) 1.2.1 | hexgrad and Xenova | Apache-2.0 |
| [Transformers.js](https://github.com/huggingface/transformers.js) | Hugging Face | Apache-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Microsoft | MIT |
| [phonemizer.js](https://www.npmjs.com/package/phonemizer) 1.2.1, which turns words into sounds | Xenova | Apache-2.0 |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng), compiled inside phonemizer.js | the eSpeak NG contributors | GPL-3.0-or-later, text in `GPL-3.0.txt` |

eSpeak NG's source is at the address above.
