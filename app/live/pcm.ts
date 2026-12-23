const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const CAPTURE_CHUNK_MS = 40;
const CAPTURE_WORKLET_URL = "/audio-capture-worklet.js";
const NOISE_GATE_MIN_RMS = 0.016;
const NOISE_GATE_MAX_RMS = 0.06;
const NOISE_GATE_FLOOR_MULTIPLIER = 2.4;
const NOISE_GATE_FLOOR_OFFSET = 0.004;
const NOISE_GATE_ATTACK_FRAMES = 2;
const NOISE_GATE_RELEASE_FRAMES = 7;
const PCM_SESSION_BLOCK_BYTES = 64 * 1024;

// 12 minutes of 16 kHz, mono, 16-bit PCM is about 23 MB. Keeping this cap
// below the server upload limit makes a completed-session transcript possible
// without retaining microphone audio outside the active browser session.
export const MAX_FINAL_TRANSCRIPT_AUDIO_BYTES = 24 * 1024 * 1024;
// Vercel Functions reject request bodies over 4.5 MB, so the final audio is
// sent as several WAVs of at most this size, split at pauses.
export const FINAL_TRANSCRIPT_SEGMENT_BYTES = 4 * 1024 * 1024;
// Long silences carry nothing to transcribe. Keeping at most this much of each
// pause (0.6 s) leaves turns clearly separated while a session's audio mostly
// fits in one upload.
const MAX_STORED_SILENCE_BYTES = Math.round(INPUT_SAMPLE_RATE * 2 * 0.6);

let captureWorkletPrefetch: Promise<void> | null = null;

// Fetch this small module while the learner reads the scenario. The actual
// AudioWorklet still attaches to the session's AudioContext later, but its
// network fetch is already warm when Start is pressed.
export function prefetchAudioCaptureWorklet() {
  if (typeof window === "undefined") return Promise.resolve();
  if (!captureWorkletPrefetch) {
    captureWorkletPrefetch = fetch(CAPTURE_WORKLET_URL, { cache: "force-cache" })
      .then(() => undefined)
      .catch((error) => {
        captureWorkletPrefetch = null;
        throw error;
      });
  }
  return captureWorkletPrefetch;
}

export function rmsFromSamples(samples: Float32Array) {
  let energy = 0;
  for (const sample of samples) {
    energy += sample * sample;
  }
  return Math.sqrt(energy / Math.max(1, samples.length));
}

/**
 * Replaces low-level room noise with silence. Two consecutive voiced chunks are
 * required, so a keyboard tap or a single sharp sound cannot start a turn.
 *
 * Once speech is accepted, keep a short release window open. Final consonants
 * and softly spoken Arabic endings often fall below a simple RMS threshold;
 * closing the gate on their first quiet chunk is what makes a final word sound
 * clipped to the model. The lead-in buffer also gives PCM transports the first
 * accepted speech chunk once the second chunk confirms it was real speech.
 */
export class AdaptiveNoiseGate {
  private noiseFloor = 0.004;
  private consecutiveSpeechFrames = 0;
  private releaseFramesRemaining = 0;
  private leadInFrames: Float32Array[] = [];

  process(samples: Float32Array) {
    const originalSamples = samples.slice();
    const level = rmsFromSamples(samples);
    const threshold = Math.max(
      NOISE_GATE_MIN_RMS,
      Math.min(NOISE_GATE_MAX_RMS, this.noiseFloor * NOISE_GATE_FLOOR_MULTIPLIER + NOISE_GATE_FLOOR_OFFSET),
    );
    const isAboveThreshold = level >= threshold;

    if (isAboveThreshold) {
      this.consecutiveSpeechFrames += 1;
      if (this.consecutiveSpeechFrames < NOISE_GATE_ATTACK_FRAMES) {
        // A single short bump is commonly a click, keyboard tap, or a burst of
        // room noise. Keep it out of the live turn until speech is sustained.
        this.leadInFrames = [originalSamples];
        samples.fill(0);
        return false;
      }
      this.releaseFramesRemaining = NOISE_GATE_RELEASE_FRAMES;
      return true;
    }

    this.consecutiveSpeechFrames = 0;
    this.noiseFloor = Math.min(NOISE_GATE_MAX_RMS, this.noiseFloor * 0.92 + level * 0.08);
    if (this.releaseFramesRemaining > 0) {
      this.releaseFramesRemaining -= 1;
      return true;
    }
    samples.fill(0);
    return false;
  }

  /**
   * Returns a copy of the tentative first speech frame once the following
   * frame confirms sustained speech. Consumers that transmit discrete PCM
   * packets can send this immediately before the accepted current packet.
   */
  takeLeadIn(isSpeech: boolean) {
    if (!isSpeech) {
      if (this.releaseFramesRemaining === 0) {
        this.leadInFrames = [];
      }
      return [];
    }

    if (this.leadInFrames.length) {
      const leadIn = this.leadInFrames;
      this.leadInFrames = [];
      return leadIn;
    }

    return [];
  }
}

export function floatTo16BitPcm(input: Float32Array): Int16Array {
  const pcm = new Int16Array(input.length);
  for (let index = 0; index < input.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, input[index] ?? 0));
    pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return pcm;
}

export function downsample(input: Float32Array, inputRate: number, outputRate: number): Float32Array {
  if (inputRate === outputRate) {
    return input;
  }

  const ratio = inputRate / outputRate;
  const length = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(length);

  for (let index = 0; index < length; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.min(input.length, Math.floor((index + 1) * ratio));
    let sum = 0;
    const count = Math.max(1, end - start);
    for (let cursor = start; cursor < end; cursor += 1) {
      sum += input[cursor] ?? 0;
    }
    output[index] = sum / count;
  }

  return output;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8Array(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/**
 * Holds the learner microphone stream only for the active practice session.
 * The buffer stores the already noise-gated PCM that powers Gemini Live, so
 * the post-session accuracy pass does not need to capture the microphone a
 * second time or retain room noise. `takeWavBlob` clears it immediately.
 */
export class PcmSessionBuffer {
  private blocks: Uint8Array[] = [];
  private activeBlock = new Uint8Array(PCM_SESSION_BLOCK_BYTES);
  private activeLength = 0;
  private byteLength = 0;
  private heardSpeech = false;
  private silentRunBytes = 0;
  // Byte offsets in the middle of pauses, where the audio can be split.
  private pausePoints: number[] = [];

  constructor(private readonly maxBytes = MAX_FINAL_TRANSCRIPT_AUDIO_BYTES) {}

  appendBase64(base64: string, isSpeech: boolean) {
    if (this.byteLength >= this.maxBytes) return;

    let input = base64ToUint8Array(base64);
    if (isSpeech) {
      this.silentRunBytes = 0;
    } else {
      const room = MAX_STORED_SILENCE_BYTES - this.silentRunBytes;
      if (room <= 0) return;
      input = input.subarray(0, room - (room % 2));
      const before = this.silentRunBytes;
      this.silentRunBytes += input.length;
      const middle = MAX_STORED_SILENCE_BYTES / 2;
      if (this.heardSpeech && before < middle && this.silentRunBytes >= middle) {
        this.pausePoints.push(this.byteLength + input.length);
      }
    }
    const accepted = input.subarray(0, this.maxBytes - this.byteLength);
    if (!accepted.length) return;
    this.heardSpeech ||= isSpeech;

    let offset = 0;
    while (offset < accepted.length) {
      if (this.activeLength === this.activeBlock.length) {
        this.blocks.push(this.activeBlock);
        this.activeBlock = new Uint8Array(PCM_SESSION_BLOCK_BYTES);
        this.activeLength = 0;
      }
      const length = Math.min(this.activeBlock.length - this.activeLength, accepted.length - offset);
      this.activeBlock.set(accepted.subarray(offset, offset + length), this.activeLength);
      this.activeLength += length;
      this.byteLength += length;
      offset += length;
    }
  }

  clear() {
    this.blocks = [];
    this.activeBlock = new Uint8Array(PCM_SESSION_BLOCK_BYTES);
    this.activeLength = 0;
    this.byteLength = 0;
    this.heardSpeech = false;
    this.silentRunBytes = 0;
    this.pausePoints = [];
  }

  /**
   * Returns the session as WAVs of at most maxWavBytes each (header
   * included), split at pauses where possible, and clears the buffer. Empty
   * when no speech was heard.
   */
  takeWavBlobs(maxWavBytes = FINAL_TRANSCRIPT_SEGMENT_BYTES): Blob[] {
    if (!this.heardSpeech || !this.byteLength) {
      this.clear();
      return [];
    }

    const pcm = new Uint8Array(this.byteLength);
    let offset = 0;
    for (const block of this.blocks) {
      pcm.set(block, offset);
      offset += block.length;
    }
    pcm.set(this.activeBlock.subarray(0, this.activeLength), offset);
    const pausePoints = this.pausePoints;
    this.clear();

    const maxPcmBytes = Math.max(2, (maxWavBytes - WAV_HEADER_BYTES) & ~1);
    const segments: Blob[] = [];
    let start = 0;
    while (pcm.length - start > maxPcmBytes) {
      const limit = start + maxPcmBytes;
      // Prefer the last pause in the back half of the window; a word cut in
      // two would be mistranscribed on both sides.
      const pause = pausePoints.filter((point) => point > start + maxPcmBytes / 2 && point <= limit).pop();
      const end = pause ?? limit;
      segments.push(pcmToWav(pcm.subarray(start, end)));
      start = end;
    }
    segments.push(pcmToWav(pcm.subarray(start)));
    return segments;
  }
}

const WAV_HEADER_BYTES = 44;

function pcmToWav(pcm: Uint8Array): Blob {
  const wav = new ArrayBuffer(WAV_HEADER_BYTES + pcm.byteLength);
  const view = new DataView(wav);
  const writeAscii = (position: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(position + index, value.charCodeAt(index));
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, INPUT_SAMPLE_RATE, true);
  view.setUint32(28, INPUT_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  new Uint8Array(wav, WAV_HEADER_BYTES).set(pcm);
  return new Blob([wav], { type: "audio/wav" });
}

export function pcm16ToFloat32(bytes: Uint8Array): Float32Array {
  const aligned = bytes.byteOffset % 2 === 0 ? bytes : bytes.slice();
  const samples = new Int16Array(aligned.buffer, aligned.byteOffset, Math.floor(aligned.byteLength / 2));
  const output = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    output[index] = (samples[index] ?? 0) / 32768;
  }
  return output;
}

function rmsFromTimeDomain(data: Uint8Array): number {
  let sum = 0;
  for (const value of data) {
    const normalized = (value - 128) / 128;
    sum += normalized * normalized;
  }
  return Math.min(1, Math.sqrt(sum / Math.max(1, data.length)) * 3.4);
}

export class PcmPlayer {
  private readonly analyser: AnalyserNode;
  private nextStartTime = 0;
  private sources: { source: AudioBufferSourceNode; gain: GainNode }[] = [];

  constructor(private readonly context: AudioContext) {
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.connect(context.destination);
  }

  /** Returns how many seconds from now the chunk will start, or null if empty. */
  playBase64(base64: string): number | null {
    const samples = pcm16ToFloat32(base64ToUint8Array(base64));
    if (!samples.length) {
      return null;
    }

    const buffer = this.context.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(this.analyser);

    const startAt = Math.max(this.context.currentTime, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;
    const activeSource = { source, gain };
    this.sources.push(activeSource);
    source.onended = () => {
      this.sources = this.sources.filter((item) => item !== activeSource);
    };
    return startAt - this.context.currentTime;
  }

  interrupt(fadeOutMs = 0) {
    const now = this.context.currentTime;
    const fadeOutSeconds = Math.max(0, fadeOutMs) / 1000;
    for (const { source, gain } of this.sources) {
      try {
        if (fadeOutSeconds) {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0, now + fadeOutSeconds);
          source.stop(now + fadeOutSeconds);
        } else {
          source.stop();
        }
      } catch {
        // Already stopped.
      }
    }
    this.sources = [];
    this.nextStartTime = now + fadeOutSeconds;
  }

  get volume() {
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    return rmsFromTimeDomain(data);
  }

  get isPlaying() {
    return this.sources.length > 0 || this.nextStartTime > this.context.currentTime + 0.04;
  }
}

export class MicCapture {
  readonly analyser: AnalyserNode;
  readonly outboundStream: MediaStream;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly processor: AudioWorkletNode;
  private readonly silent: GainNode;
  private readonly outboundGate: GainNode;
  private readonly outboundDestination: MediaStreamAudioDestinationNode;

  static async create(
    context: AudioContext,
    stream: MediaStream,
    onPcm: (base64: string, samples: Float32Array, isSpeech: boolean) => void,
  ) {
    await context.audioWorklet.addModule(CAPTURE_WORKLET_URL);
    return new MicCapture(context, stream, onPcm);
  }

  private constructor(
    private readonly context: AudioContext,
    stream: MediaStream,
    private readonly onPcm: (base64: string, samples: Float32Array, isSpeech: boolean) => void,
  ) {
    this.source = context.createMediaStreamSource(stream);
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    this.processor = new AudioWorkletNode(context, "sahra-pcm-capture", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: { chunkFrames: Math.round(context.sampleRate * (CAPTURE_CHUNK_MS / 1000)) },
    });
    this.silent = context.createGain();
    this.silent.gain.value = 0;
    this.outboundGate = context.createGain();
    // The provider must receive silence until the same gate that powers the
    // local turn boundary has seen sustained learner speech.
    this.outboundGate.gain.value = 0;
    this.outboundDestination = context.createMediaStreamDestination();
    this.outboundStream = this.outboundDestination.stream;
    const noiseGate = new AdaptiveNoiseGate();

    this.processor.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const input = event.data;
      const isSpeech = noiseGate.process(input);
      const leadIn = noiseGate.takeLeadIn(isSpeech);
      this.outboundGate.gain.setValueAtTime(isSpeech ? 1 : 0, context.currentTime);
      [...leadIn, input].forEach((frame) => {
        const downsampled = downsample(frame, context.sampleRate, INPUT_SAMPLE_RATE);
        const pcm = floatTo16BitPcm(downsampled);
        const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
        this.onPcm(uint8ToBase64(bytes), frame, isSpeech);
      });
    };

    this.source.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.silent);
    this.silent.connect(context.destination);
    this.processor.connect(this.outboundGate);
    this.outboundGate.connect(this.outboundDestination);
  }

  get volume() {
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    return rmsFromTimeDomain(data);
  }

  stop() {
    this.processor.port.onmessage = null;
    this.processor.port.close();
    try {
      this.processor.disconnect();
      this.analyser.disconnect();
      this.source.disconnect();
      this.silent.disconnect();
      this.outboundGate.disconnect();
    } catch {
      // Already disconnected.
    }
    this.outboundStream.getTracks().forEach((track) => track.stop());
  }
}

export const PCM_INPUT_MIME = "audio/pcm;rate=16000";
