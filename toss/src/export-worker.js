self.onmessage = async ({ data: { width, height, rgba } }) => {
  try {
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
    const bytes = await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
    const chunks = [], array = new Uint8Array(bytes);
    for (let i = 0; i < array.length; i += 16384) chunks.push(String.fromCharCode(...array.subarray(i, i + 16384)));
    self.postMessage({ data: btoa(chunks.join('')) });
  } catch { self.postMessage({ error: true }); }
};
