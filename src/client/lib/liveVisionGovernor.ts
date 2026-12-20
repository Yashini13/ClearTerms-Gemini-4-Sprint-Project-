export const VISION_GRID_SIZE = 32;
export const VISION_PIXEL_COUNT = VISION_GRID_SIZE * VISION_GRID_SIZE; // 1024

export interface FrameMetrics {
  motionDelta: number; // 0.0 .. 1.0 normalized mean absolute luminance delta
  sharpnessScore: number; // 3x3 Laplacian variance
}

export type FrameGateReason =
  | 'sent'
  | 'rate_limited'
  | 'static_scene'
  | 'blurry';

export interface FrameGateDecision {
  shouldSend: boolean;
  reason: FrameGateReason;
}

export interface VisionGovernorTelemetry {
  framesEvaluated: number;
  framesSent: number;
  framesSkippedStatic: number;
  framesSkippedBlurry: number;
  tokenSavingsPercent: number;
  lastSharpnessScore: number;
  lastMotionDelta: number;
}

/**
 * Computes normalized motion difference (0..1) and 3x3 discrete Laplacian
 * sharpness variance over a 32x32 grayscale buffer.
 */
export function computeFrameMetrics(
  currGray32: Uint8Array,
  prevGray32: Uint8Array | null
): FrameMetrics {
  if (currGray32.length !== VISION_PIXEL_COUNT) {
    throw new Error(
      `Expected ${VISION_PIXEL_COUNT} grayscale bytes (32x32), got ${currGray32.length}`
    );
  }

  let motionDelta = 1.0;
  if (prevGray32 && prevGray32.length === VISION_PIXEL_COUNT) {
    let diffSum = 0;
    for (let i = 0; i < VISION_PIXEL_COUNT; i++) {
      diffSum += Math.abs(currGray32[i] - prevGray32[i]);
    }
    motionDelta = diffSum / (VISION_PIXEL_COUNT * 255);
  }

  // 3x3 discrete Laplacian kernel: [0, 1, 0; 1, -4, 1; 0, 1, 0] over interior 30x30
  const interiorCount = (VISION_GRID_SIZE - 2) * (VISION_GRID_SIZE - 2);
  const laplacians = new Float64Array(interiorCount);
  let sumLap = 0;
  let idx = 0;

  for (let y = 1; y < VISION_GRID_SIZE - 1; y++) {
    for (let x = 1; x < VISION_GRID_SIZE - 1; x++) {
      const c = currGray32[y * VISION_GRID_SIZE + x];
      const top = currGray32[(y - 1) * VISION_GRID_SIZE + x];
      const bottom = currGray32[(y + 1) * VISION_GRID_SIZE + x];
      const left = currGray32[y * VISION_GRID_SIZE + (x - 1)];
      const right = currGray32[y * VISION_GRID_SIZE + (x + 1)];
      const lap = top + bottom + left + right - 4 * c;
      laplacians[idx++] = lap;
      sumLap += lap;
    }
  }

  const meanLap = sumLap / interiorCount;
  let varianceSum = 0;
  for (let i = 0; i < interiorCount; i++) {
    const d = laplacians[i] - meanLap;
    varianceSum += d * d;
  }
  const sharpnessScore = varianceSum / interiorCount;

  return {
    motionDelta,
    sharpnessScore,
  };
}

export function shouldTransmitFrame(params: {
  isFirstFrame: boolean;
  forceSnap: boolean;
  motionDelta: number;
  sharpnessScore: number;
  elapsedMs: number;
  minIntervalMs?: number;
  motionThreshold?: number;
  blurThreshold?: number;
}): FrameGateDecision {
  const minIntervalMs = params.minIntervalMs ?? 1000;
  const motionThreshold = params.motionThreshold ?? 0.06;
  const blurThreshold = params.blurThreshold ?? 15;

  if (params.forceSnap) {
    // Manual "Snap Current Page" override: allow unless completely uniform/blurred
    if (params.sharpnessScore < blurThreshold * 0.25) {
      return { shouldSend: false, reason: 'blurry' };
    }
    return { shouldSend: true, reason: 'sent' };
  }

  if (!params.isFirstFrame && params.elapsedMs < minIntervalMs) {
    return { shouldSend: false, reason: 'rate_limited' };
  }

  if (params.sharpnessScore < blurThreshold) {
    return { shouldSend: false, reason: 'blurry' };
  }

  if (!params.isFirstFrame && params.motionDelta < motionThreshold) {
    return { shouldSend: false, reason: 'static_scene' };
  }

  return { shouldSend: true, reason: 'sent' };
}

export class LiveVisionGovernor {
  private lastSentGray32: Uint8Array | null = null;
  private lastSentAtMs = 0;
  private framesEvaluated = 0;
  private framesSent = 0;
  private framesSkippedStatic = 0;
  private framesSkippedBlurry = 0;
  private lastSharpnessScore = 0;
  private lastMotionDelta = 0;

  public evaluateGray32(
    gray32: Uint8Array,
    opts: { nowMs?: number; forceSnap?: boolean } = {}
  ): FrameGateDecision {
    const nowMs = opts.nowMs ?? Date.now();
    const forceSnap = Boolean(opts.forceSnap);
    this.framesEvaluated += 1;

    const isFirstFrame = this.lastSentGray32 === null;
    const elapsedMs = isFirstFrame ? Infinity : nowMs - this.lastSentAtMs;
    const metrics = computeFrameMetrics(gray32, this.lastSentGray32);

    this.lastSharpnessScore = Math.round(metrics.sharpnessScore * 10) / 10;
    this.lastMotionDelta = Math.round(metrics.motionDelta * 1000) / 1000;

    const decision = shouldTransmitFrame({
      isFirstFrame,
      forceSnap,
      motionDelta: metrics.motionDelta,
      sharpnessScore: metrics.sharpnessScore,
      elapsedMs,
    });

    if (decision.shouldSend) {
      this.framesSent += 1;
      this.lastSentAtMs = nowMs;
      this.lastSentGray32 = new Uint8Array(gray32);
    } else if (decision.reason === 'blurry') {
      this.framesSkippedBlurry += 1;
    } else if (decision.reason === 'static_scene') {
      this.framesSkippedStatic += 1;
    }

    return decision;
  }

  public getTelemetry(): VisionGovernorTelemetry {
    const skipped = Math.max(0, this.framesEvaluated - this.framesSent);
    const tokenSavingsPercent =
      this.framesEvaluated > 0
        ? Math.round((skipped / this.framesEvaluated) * 100)
        : 0;

    return {
      framesEvaluated: this.framesEvaluated,
      framesSent: this.framesSent,
      framesSkippedStatic: this.framesSkippedStatic,
      framesSkippedBlurry: this.framesSkippedBlurry,
      tokenSavingsPercent,
      lastSharpnessScore: this.lastSharpnessScore,
      lastMotionDelta: this.lastMotionDelta,
    };
  }

  public reset(): void {
    this.lastSentGray32 = null;
    this.lastSentAtMs = 0;
    this.framesEvaluated = 0;
    this.framesSent = 0;
    this.framesSkippedStatic = 0;
    this.framesSkippedBlurry = 0;
    this.lastSharpnessScore = 0;
    this.lastMotionDelta = 0;
  }
}

/**
 * Browser helper: samples video onto 32x32 grayscale for LiveVisionGovernor,
 * and encodes a crisp max-768px JPEG frame ONLY when approved.
 */
export function captureGovernedVideoFrame(
  videoEl: HTMLVideoElement,
  governor: LiveVisionGovernor,
  smallCanvas: HTMLCanvasElement,
  fullCanvas: HTMLCanvasElement,
  forceSnap = false
): {
  decision: FrameGateDecision;
  jpegBase64?: string;
  telemetry: VisionGovernorTelemetry;
} {
  if (videoEl.readyState < 2 || videoEl.videoWidth === 0) {
    return {
      decision: { shouldSend: false, reason: 'blurry' },
      telemetry: governor.getTelemetry(),
    };
  }

  smallCanvas.width = VISION_GRID_SIZE;
  smallCanvas.height = VISION_GRID_SIZE;
  const sCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) {
    return {
      decision: { shouldSend: false, reason: 'blurry' },
      telemetry: governor.getTelemetry(),
    };
  }

  sCtx.drawImage(videoEl, 0, 0, VISION_GRID_SIZE, VISION_GRID_SIZE);
  const imgData = sCtx.getImageData(0, 0, VISION_GRID_SIZE, VISION_GRID_SIZE).data;
  const gray32 = new Uint8Array(VISION_PIXEL_COUNT);
  for (let i = 0; i < VISION_PIXEL_COUNT; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    gray32[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }

  const decision = governor.evaluateGray32(gray32, { forceSnap });
  if (!decision.shouldSend) {
    return { decision, telemetry: governor.getTelemetry() };
  }

  const maxDim = 768;
  const scale = Math.min(
    1,
    maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight)
  );
  fullCanvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
  fullCanvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
  const fCtx = fullCanvas.getContext('2d');
  if (!fCtx) {
    return { decision, telemetry: governor.getTelemetry() };
  }
  fCtx.drawImage(videoEl, 0, 0, fullCanvas.width, fullCanvas.height);
  const dataUrl = fullCanvas.toDataURL('image/jpeg', 0.76);
  const jpegBase64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');

  return {
    decision,
    jpegBase64,
    telemetry: governor.getTelemetry(),
  };
}
