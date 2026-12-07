import { encodeTransfer, decodeTransfer } from './transfer-codec.mjs';
self.onmessage = async ({ data }) => {
  try {
    const result = await (data.action === 'encode'
      ? encodeTransfer(data.value)
      : decodeTransfer(data.value));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
