import { describe, expect, it } from 'vitest';
import {
  LiveVisionGovernor,
  VISION_GRID_SIZE,
  VISION_PIXEL_COUNT,
} from '../src/client/lib/liveVisionGovernor';

function createSharpCheckerboardFrame(invert = false): Uint8Array {
  const buf = new Uint8Array(VISION_PIXEL_COUNT);
  for (let y = 0; y < VISION_GRID_SIZE; y++) {
    for (let x = 0; x < VISION_GRID_SIZE; x++) {
      const bit = ((x >> 1) + (y >> 1)) % 2 === 0;
      const on = invert ? !bit : bit;
      buf[y * VISION_GRID_SIZE + x] = on ? 235 : 25;
    }
  }
  return buf;
}

function createUniformBlurredFrame(val = 128): Uint8Array {
  const buf = new Uint8Array(VISION_PIXEL_COUNT);
  buf.fill(val);
  return buf;
}

describe('liveVisionGovernor.test.ts — Priority #2 Frame-Diff & Blur Gate', () => {
  it('approves crisp initial frame and skips identical static follow-up frames (token savings)', () => {
    const gov = new LiveVisionGovernor();
    const page1 = createSharpCheckerboardFrame(false);

    const d1 = gov.evaluateGray32(page1, { nowMs: 1000 });
    expect(d1.shouldSend).toBe(true);
    expect(d1.reason).toBe('sent');

    // Identical static frame 4 subsequent seconds -> all skipped!
    for (let t = 2100; t <= 5500; t += 1100) {
      const d = gov.evaluateGray32(page1, { nowMs: t });
      expect(d.shouldSend).toBe(false);
      expect(d.reason).toBe('static_scene');
    }

    const stats = gov.getTelemetry();
    expect(stats.framesEvaluated).toBe(5);
    expect(stats.framesSent).toBe(1);
    expect(stats.tokenSavingsPercent).toBe(80);
  });

  it('blocks motion-blurred / uniform frames with low Laplacian variance', () => {
    const gov = new LiveVisionGovernor();
    const blurry = createUniformBlurredFrame(120);

    const res = gov.evaluateGray32(blurry, { nowMs: 1000 });
    expect(res.shouldSend).toBe(false);
    expect(res.reason).toBe('blurry');
    expect(gov.getTelemetry().framesSkippedBlurry).toBe(1);
  });

  it('approves sharp new page when pixel delta exceeds threshold and respects forceSnap override', () => {
    const gov = new LiveVisionGovernor();
    const pageA = createSharpCheckerboardFrame(false);
    const pageB = createSharpCheckerboardFrame(true);

    expect(gov.evaluateGray32(pageA, { nowMs: 1000 }).shouldSend).toBe(true);
    // Sharp new page after 1.2s -> sent
    const pageBDecision = gov.evaluateGray32(pageB, { nowMs: 2200 });
    expect(pageBDecision.shouldSend).toBe(true);

    // Manual Snap Current Page even on static page within <1s -> sent if sharp
    const snapSharp = gov.evaluateGray32(pageB, {
      nowMs: 2500,
      forceSnap: true,
    });
    expect(snapSharp.shouldSend).toBe(true);

    // Manual Snap on severely blurred/covered lens -> warns blurry
    const snapCoveredLens = gov.evaluateGray32(createUniformBlurredFrame(40), {
      nowMs: 2600,
      forceSnap: true,
    });
    expect(snapCoveredLens.shouldSend).toBe(false);
    expect(snapCoveredLens.reason).toBe('blurry');
  });
});
