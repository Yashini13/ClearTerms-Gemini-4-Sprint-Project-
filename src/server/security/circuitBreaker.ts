export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitOpenError extends Error {
  constructor(serviceName: string) {
    super(`Circuit breaker is OPEN for ${serviceName}`);
    this.name = 'CircuitOpenError';
  }
}

export interface CircuitBreakerOptions {
  readonly name: string;
  readonly failureThreshold?: number;
  readonly cooldownMs?: number;
}

export class CircuitBreaker {
  public readonly name: string;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAtMs = 0;

  constructor(opts: CircuitBreakerOptions) {
    this.name = opts.name;
    this.failureThreshold = opts.failureThreshold ?? 3;
    this.cooldownMs = opts.cooldownMs ?? 45_000;
  }

  public getState(nowMs = Date.now()): CircuitState {
    if (
      this.state === 'OPEN' &&
      nowMs - this.openedAtMs >= this.cooldownMs
    ) {
      return 'HALF_OPEN';
    }
    return this.state;
  }

  public async execute<T>(
    operation: () => Promise<T>,
    nowMs = Date.now()
  ): Promise<T> {
    const current = this.getState(nowMs);
    if (current === 'OPEN') {
      throw new CircuitOpenError(this.name);
    }

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(Date.now());
      throw err;
    }
  }

  private onSuccess(): void {
    this.consecutiveFailures = 0;
    this.state = 'CLOSED';
  }

  private onFailure(nowMs: number): void {
    this.consecutiveFailures += 1;
    if (
      this.state === 'HALF_OPEN' ||
      this.consecutiveFailures >= this.failureThreshold
    ) {
      this.state = 'OPEN';
      this.openedAtMs = nowMs;
    }
  }
}

export const decisionCircuitBreaker = new CircuitBreaker({
  name: 'gemini-decision-2',
  failureThreshold: 3,
  cooldownMs: 45_000,
});

export const ttsCircuitBreaker = new CircuitBreaker({
  name: 'gemini-tts',
  failureThreshold: 3,
  cooldownMs: 45_000,
});
