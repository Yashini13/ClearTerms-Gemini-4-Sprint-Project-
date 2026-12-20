function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToInt16Array(b64: string): Int16Array {
  const binary = atob(b64);
  const byteLen = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export class LiveAudioEngine {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private activePlaybackNodes = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;

  public async startMicrophone(params: {
    onPcm16Chunk: (pcm16Base64: string) => void;
    onRmsLevel?: (rms: number) => void;
  }): Promise<void> {
    this.stopMicrophone();

    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    this.inputCtx = new AudioContext({ sampleRate: 16000 });
    this.sourceNode = this.inputCtx.createMediaStreamSource(this.micStream);
    this.processorNode = this.inputCtx.createScriptProcessor(4096, 1, 1);

    this.processorNode.onaudioprocess = (event) => {
      const floatSamples = event.inputBuffer.getChannelData(0);
      const pcm16 = new Int16Array(floatSamples.length);
      let sumSquares = 0;

      for (let i = 0; i < floatSamples.length; i++) {
        const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
        sumSquares += clamped * clamped;
        pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      }

      if (params.onRmsLevel) {
        const rms = Math.min(1, Math.sqrt(sumSquares / floatSamples.length) * 4);
        params.onRmsLevel(rms);
      }

      params.onPcm16Chunk(arrayBufferToBase64(pcm16.buffer));
    };

    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(this.inputCtx.destination);
  }

  public enqueuePcm24Playback(pcm24Base64: string): void {
    if (!pcm24Base64) return;
    if (!this.outputCtx) {
      this.outputCtx = new AudioContext({ sampleRate: 24000 });
      this.nextStartTime = this.outputCtx.currentTime;
    }

    if (this.outputCtx.state === 'suspended') {
      this.outputCtx.resume().catch(() => null);
    }

    const int16 = base64ToInt16Array(pcm24Base64);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const bufferSource = this.outputCtx.createBufferSource();
    bufferSource.buffer = audioBuffer;
    bufferSource.connect(this.outputCtx.destination);

    const startAt = Math.max(this.outputCtx.currentTime, this.nextStartTime);
    bufferSource.start(startAt);
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activePlaybackNodes.add(bufferSource);
    bufferSource.onended = () => {
      this.activePlaybackNodes.delete(bufferSource);
    };
  }

  /**
   * Immediately flushes scheduled playback buffers on user barge-in (interrupted).
   */
  public flushPlayback(): void {
    for (const node of this.activePlaybackNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activePlaybackNodes.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  public stopMicrophone(): void {
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    if (this.inputCtx) {
      this.inputCtx.close().catch(() => null);
      this.inputCtx = null;
    }
  }

  public stopAll(): void {
    this.stopMicrophone();
    this.flushPlayback();
    if (this.outputCtx) {
      this.outputCtx.close().catch(() => null);
      this.outputCtx = null;
    }
  }
}
