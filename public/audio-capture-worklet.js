class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const configuredFrames = Number(options.processorOptions?.chunkFrames);
    this.chunkFrames = Number.isFinite(configuredFrames) && configuredFrames > 0
      ? Math.floor(configuredFrames)
      : Math.round(sampleRate * 0.04);
    this.samples = new Float32Array(this.chunkFrames);
    this.offset = 0;
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    // Copy audio through the worklet so the application can route a gated
    // version of this signal to a MediaStream destination. The local monitor
    // remains silent; only the outbound branch can be opened by MicCapture.
    if (output) {
      if (input) output.set(input);
      else output.fill(0);
    }
    if (!input) return true;

    let inputOffset = 0;
    while (inputOffset < input.length) {
      const count = Math.min(this.chunkFrames - this.offset, input.length - inputOffset);
      this.samples.set(input.subarray(inputOffset, inputOffset + count), this.offset);
      this.offset += count;
      inputOffset += count;

      if (this.offset === this.chunkFrames) {
        const chunk = this.samples;
        this.port.postMessage(chunk, [chunk.buffer]);
        this.samples = new Float32Array(this.chunkFrames);
        this.offset = 0;
      }
    }

    return true;
  }
}

registerProcessor("sahra-pcm-capture", PcmCaptureProcessor);
