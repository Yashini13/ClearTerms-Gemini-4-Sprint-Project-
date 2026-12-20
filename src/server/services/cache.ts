import crypto from 'node:crypto';
import type {
  DecisionSummary,
  NumericGuardReport,
  OfferExtraction,
  VerdictPayload,
} from '../../shared/types';
import { serverConfig } from '../config';

export function sha256Hex(input: Buffer | string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export class LruCache<V> {
  private readonly maxEntries: number;
  private readonly store = new Map<string, V>();

  constructor(maxEntries = serverConfig.cacheMaxEntries) {
    this.maxEntries = Math.max(5, maxEntries);
  }

  public get(key: string): V | undefined {
    const val = this.store.get(key);
    if (val === undefined) {
      return undefined;
    }
    // Refresh recency
    this.store.delete(key);
    this.store.set(key, val);
    return val;
  }

  public set(key: string, value: V): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, value);
  }

  public get size(): number {
    return this.store.size;
  }
}

export interface CachedOfferAuditEntry {
  extraction: OfferExtraction;
  decisionSummary: DecisionSummary;
  verdict: VerdictPayload;
  numericGuard: NumericGuardReport;
}

export const analysisCache = new LruCache<CachedOfferAuditEntry>(
  serverConfig.cacheMaxEntries
);

export const ttsCache = new LruCache<Buffer>(serverConfig.cacheMaxEntries);
