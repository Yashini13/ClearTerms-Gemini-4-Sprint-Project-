import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Modality, Type, type FunctionDeclaration, type Session } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import {
  calculateLoanAudit,
  calculateShopOwnerUnits,
  formatInr,
  simulateLatePayment,
  simulatePrepayment,
} from '../../shared/calculator';
import {
  DEFAULT_DAILY_EARNINGS_INR,
  DEFAULT_LOCALE,
} from '../../shared/constants';
import {
  buildCalculatorAllowlist,
  enforceNumericGuard,
} from '../../shared/numericGuard';
import { evaluateOfferRules } from '../../shared/rulesEngine';
import { validateOfferExtraction } from '../../shared/schemas';
import type {
  CalculationResult,
  OfferExtraction,
  SupportedLocale,
} from '../../shared/types';
import { serverConfig } from '../config';
import { safeLog } from '../security/piiScrubber';
import {
  LIVE_MAX_SESSION_SECONDS,
  consumeWsTicket,
} from '../security/sessionTicket';
import { getGenAiBeta } from '../services/geminiClient';

const MAX_WS_PAYLOAD_BYTES = 512 * 1024; // 512 KB per WS message
const IDLE_TIMEOUT_MS = 45_000;

const LIVE_CALCULATOR_TOOLS: FunctionDeclaration[] = [
  {
    name: 'calculate_true_apr',
    description:
      'Deterministically computes True Reducing APR, net cash received, total repayment, and extra rupee cost for a loan offer.',
    parameters: {
      type: Type.OBJECT,
      required: ['sanctioned', 'emi_amount', 'tenure_months'],
      properties: {
        sanctioned: { type: Type.NUMBER, description: 'Sanctioned loan amount in INR' },
        net_received: {
          type: Type.NUMBER,
          description: 'Actual cash disbursed in hand after upfront deductions in INR',
        },
        emi_amount: { type: Type.NUMBER, description: 'Periodic installment amount in INR' },
        tenure_months: { type: Type.NUMBER, description: 'Repayment tenure in months' },
        stated_rate: { type: Type.NUMBER, description: 'Advertised annual interest rate %' },
        rate_type: {
          type: Type.STRING,
          description: '"flat", "reducing", or "unknown"',
        },
      },
    },
  },
  {
    name: 'simulate_late_payment',
    description:
      'Deterministically calculates the exact rupee penalty for missing or delaying EMI payments (including compounding monthly late fees).',
    parameters: {
      type: Type.OBJECT,
      required: ['emi_amount', 'months_delayed'],
      properties: {
        emi_amount: { type: Type.NUMBER, description: 'EMI amount in INR' },
        fixed_late_fee: { type: Type.NUMBER, description: 'Fixed bounce/late charge in INR' },
        monthly_penalty_percent: {
          type: Type.NUMBER,
          description: 'Monthly overdue interest %',
        },
        compounds: {
          type: Type.BOOLEAN,
          description: 'Whether late interest compounds monthly',
        },
        months_delayed: { type: Type.NUMBER, description: 'Months delayed (1 to 12)' },
      },
    },
  },
  {
    name: 'simulate_prepayment',
    description:
      'Deterministically calculates remaining principal, foreclosure penalty fee, and net interest saved if prepaying early at month N.',
    parameters: {
      type: Type.OBJECT,
      required: ['sanctioned', 'emi_amount', 'tenure_months', 'prepay_at_month'],
      properties: {
        sanctioned: { type: Type.NUMBER },
        emi_amount: { type: Type.NUMBER },
        tenure_months: { type: Type.NUMBER },
        prepay_at_month: { type: Type.NUMBER },
        foreclosure_penalty_percent: { type: Type.NUMBER },
        flat_foreclosure_fee: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'convert_to_shop_earnings',
    description:
      'Converts a rupee amount (EMI, fee, or extra cost) into days of shop-owner daily earnings.',
    parameters: {
      type: Type.OBJECT,
      required: ['rupee_amount', 'daily_earnings'],
      properties: {
        rupee_amount: { type: Type.NUMBER },
        daily_earnings: { type: Type.NUMBER },
      },
    },
  },
];

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_WS_PAYLOAD_BYTES,
});

function sendJsonSafe(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function handleLiveWebSocketUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer
): void {
  const hostUrl = new URL(
    req.url || '/',
    `http://${req.headers.host || 'localhost'}`
  );
  const ticket = hostUrl.searchParams.get('ticket') || '';
  const clientIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : '') ||
    req.socket.remoteAddress ||
    'unknown';
  const origin =
    typeof req.headers.origin === 'string' ? req.headers.origin : '';

  const verification = consumeWsTicket({ ticket, clientIp, origin });
  if (!verification.valid) {
    safeLog.warn('ws_upgrade_rejected', {
      reason: verification.reason,
      origin,
    });
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    bindLiveClientConnection(ws);
  });
}

function bindLiveClientConnection(ws: WebSocket): void {
  let geminiSession: Session | null = null;
  let activeOffer: OfferExtraction | null = null;
  let activeCalc: CalculationResult | null = null;
  let activeLocale: SupportedLocale = DEFAULT_LOCALE;
  let dailyEarnings = DEFAULT_DAILY_EARNINGS_INR;
  let closed = false;

  const sessionEndMs = Date.now() + LIVE_MAX_SESSION_SECONDS * 1000;

  const hardDurationTimer = setTimeout(() => {
    sendJsonSafe(ws, {
      type: 'error',
      code: 'SESSION_MAX_DURATION',
      recoverable: true,
      suggestFallback: false,
      message: '3-minute counter session limit reached. Tap Start to continue.',
    });
    cleanupSession();
  }, LIVE_MAX_SESSION_SECONDS * 1000);

  const warningTimer = setTimeout(() => {
    sendJsonSafe(ws, {
      type: 'session_expiring',
      remainingSeconds: 15,
    });
  }, Math.max(1000, (LIVE_MAX_SESSION_SECONDS - 15) * 1000));

  let idleTimer = setTimeout(() => {
    sendJsonSafe(ws, {
      type: 'error',
      code: 'IDLE_TIMEOUT',
      recoverable: true,
      suggestFallback: false,
      message: 'Session paused due to inactivity.',
    });
    cleanupSession();
  }, IDLE_TIMEOUT_MS);

  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      cleanupSession();
    }, IDLE_TIMEOUT_MS);
  };

  function cleanupSession(): void {
    if (closed) return;
    closed = true;
    clearTimeout(hardDurationTimer);
    clearTimeout(warningTimer);
    clearTimeout(idleTimer);
    if (geminiSession) {
      try {
        geminiSession.close();
      } catch {
        // Ignore close errors
      }
      geminiSession = null;
    }
    if (ws.readyState === WebSocket.OPEN) {
      ws.close(1000, 'Session ended');
    }
  }

  ws.on('message', async (rawData) => {
    resetIdle();
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || '');

    if (type === 'ping') {
      sendJsonSafe(ws, { type: 'pong' });
      return;
    }

    if (type === 'setup' && !geminiSession) {
      if (!serverConfig.hasGeminiKey) {
        sendJsonSafe(ws, {
          type: 'error',
          code: 'NO_API_KEY',
          recoverable: false,
          suggestFallback: true,
          message:
            'GEMINI_API_KEY is not configured. Use Tap-to-Record Demo Fallback.',
        });
        cleanupSession();
        return;
      }

      activeLocale =
        msg.locale === 'hi-IN' ||
        msg.locale === 'mr-IN' ||
        msg.locale === 'en-IN'
          ? msg.locale
          : DEFAULT_LOCALE;
      dailyEarnings =
        typeof msg.dailyEarnings === 'number' && msg.dailyEarnings > 0
          ? msg.dailyEarnings
          : DEFAULT_DAILY_EARNINGS_INR;

      if (msg.activeExtraction && typeof msg.activeExtraction === 'object') {
        activeOffer = validateOfferExtraction(msg.activeExtraction);
        activeCalc = calculateLoanAudit(activeOffer, { dailyEarnings });
      }

      const contextSeedBlock =
        activeOffer && activeCalc
          ? `\nACTIVE SCANNED LOAN OFFER IN MEMORY (use these verified numbers directly or call tools for new what-ifs):\n${JSON.stringify({
              lender: activeOffer.lender_name,
              sanctioned_inr: activeCalc.amount_sanctioned,
              net_received_inr: activeCalc.net_disbursed,
              emi_inr: activeCalc.periodic_installment,
              tenure_count: activeCalc.payment_count,
              stated_rate_pct: activeOffer.stated_rate,
              rate_type: activeOffer.rate_type,
              computed_true_apr_pct: activeCalc.true_apr_nominal,
              total_repayment_inr: activeCalc.total_repayment,
              total_extra_cost_inr: activeCalc.total_extra_cost,
              late_fee_terms: activeOffer.late_fee_terms,
              prepayment_terms: activeOffer.prepayment_penalty_terms,
            })}`
          : '\nNo prior scan loaded yet — watch the camera frames for loan terms and ALWAYS call calculator tools before stating any APR, total cost, or penalty.';

      const systemInstruction = `You are ClearTerms "Friend at the Counter", a calm, trustworthy spoken loan-offer advisor for Indian borrowers and shop owners.
Default UI locale is ${activeLocale}, BUT ALWAYS detect and reply strictly in the EXACT SAME LANGUAGE the borrower just spoke (Marathi in Devanagari if asked in Marathi, Hindi in Devanagari if asked in Hindi, Indian English if asked in English) — override the UI locale whenever the borrower speaks a different language.
CRITICAL RULES:
1. NEVER calculate APR, EMI totals, late fees, or prepayment costs mentally. ALWAYS invoke the provided calculator functions (calculate_true_apr, simulate_late_payment, simulate_prepayment, convert_to_shop_earnings) and speak ONLY the exact returned numbers.
2. Organize your answer as 2 to 3 brief, clear, counter-friendly points with key terms and verified numbers clearly stated (no long paragraphs).
3. Informational only: say "warning sign" or "APR mismatch" — NEVER say "illegal" or "scam".${contextSeedBlock}`;

      try {
        const ai = getGenAiBeta();
        geminiSession = await ai.live.connect({
          model: serverConfig.models.live,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_CALCULATOR_TOOLS }],
          },
          callbacks: {
            onopen: () => {
              sendJsonSafe(ws, {
                type: 'session_ready',
                seededWithOffer: Boolean(activeOffer),
                expiresAt: sessionEndMs,
              });
            },
            onmessage: (serverMsg) => {
              if (closed) return;

              // 1. Handle deterministic tool calls
              if (serverMsg.toolCall?.functionCalls?.length) {
                const responses = serverMsg.toolCall.functionCalls.map((fc) => {
                  const args = (fc.args ?? {}) as Record<string, unknown>;
                  const executed = executeDeterministicLiveTool(
                    fc.name || '',
                    args,
                    dailyEarnings
                  );

                  sendJsonSafe(ws, {
                    type: 'tool_card',
                    toolName: fc.name,
                    headline: executed.headline,
                    formattedValue: executed.formattedValue,
                    formula: executed.formula,
                  });

                  return {
                    id: fc.id,
                    name: fc.name,
                    response: executed.toolResult,
                  };
                });

                geminiSession?.sendToolResponse({
                  functionResponses: responses,
                });
              }

              const sc = serverMsg.serverContent;
              if (!sc) return;

              if (sc.interrupted) {
                sendJsonSafe(ws, { type: 'interrupted' });
              }

              if (sc.inputTranscription?.text) {
                sendJsonSafe(ws, {
                  type: 'transcript_in',
                  text: sc.inputTranscription.text,
                  final: Boolean(sc.inputTranscription.finished),
                });
              }

              if (sc.outputTranscription?.text) {
                let textOut = sc.outputTranscription.text;
                let mathVerified = true;

                if (sc.outputTranscription.finished && activeOffer && activeCalc) {
                  const rules = evaluateOfferRules(activeOffer, activeCalc);
                  const allowlist = buildCalculatorAllowlist(
                    activeOffer,
                    activeCalc,
                    rules.flags
                  );
                  const guard = enforceNumericGuard({
                    verdictText: textOut,
                    questions: ['Check KFS'],
                    allowlist,
                    offer: activeOffer,
                    calculation: activeCalc,
                    overallRisk: rules.overallRisk,
                    locale: activeLocale,
                  });
                  mathVerified = guard.math_verified_badge;
                }

                sendJsonSafe(ws, {
                  type: 'transcript_out',
                  text: textOut,
                  final: Boolean(sc.outputTranscription.finished),
                  mathVerified,
                });
              }

              const parts = sc.modelTurn?.parts ?? [];
              for (const part of parts) {
                if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/')) {
                  sendJsonSafe(ws, {
                    type: 'audio_out',
                    pcm24Base64: part.inlineData.data,
                  });
                }
              }
            },
            onerror: (errEvt) => {
              safeLog.warn('live_gemini_ws_error', {
                message: String((errEvt as { message?: string })?.message || 'ws_error'),
              });
              sendJsonSafe(ws, {
                type: 'error',
                code: 'UPSTREAM_LIVE_ERROR',
                recoverable: true,
                suggestFallback: true,
                message:
                  'Live voice stream interrupted. You can reconnect or use Tap-to-Record below.',
              });
            },
            onclose: () => {
              cleanupSession();
            },
          },
        });
      } catch (err) {
        safeLog.error('live_connect_failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        sendJsonSafe(ws, {
          type: 'error',
          code: 'LIVE_CONNECT_FAILED',
          recoverable: false,
          suggestFallback: true,
          message:
            'Could not connect to Gemini Live right now. Use Tap-to-Record fallback below.',
        });
        cleanupSession();
      }
      return;
    }

    if (!geminiSession) return;

    if (type === 'audio_chunk' && typeof msg.pcm16Base64 === 'string') {
      geminiSession.sendRealtimeInput({
        media: {
          data: msg.pcm16Base64,
          mimeType: 'audio/pcm;rate=16000',
        },
      });
    } else if (type === 'video_frame' && typeof msg.jpegBase64 === 'string') {
      geminiSession.sendRealtimeInput({
        media: {
          data: msg.jpegBase64,
          mimeType: 'image/jpeg',
        },
      });
    } else if (type === 'client_turn_complete') {
      geminiSession.sendClientContent({ turnComplete: true });
    }
  });

  ws.on('close', () => cleanupSession());
  ws.on('error', () => cleanupSession());
}

function executeDeterministicLiveTool(
  name: string,
  args: Record<string, unknown>,
  defaultDailyEarnings: number
): {
  headline: string;
  formattedValue: string;
  formula: string;
  toolResult: Record<string, unknown>;
} {
  if (name === 'simulate_late_payment') {
    const emi = Math.max(100, Number(args.emi_amount) || 5000);
    const fixed = Math.max(0, Number(args.fixed_late_fee) || 0);
    const pct = Math.max(0, Number(args.monthly_penalty_percent) || 0);
    const compounds = Boolean(args.compounds);
    const months = Math.max(1, Number(args.months_delayed) || 1);

    const syntheticOffer = validateOfferExtraction({
      amount_sanctioned: emi * 12,
      emi_amount: emi,
      tenure_months: 12,
      late_fee_terms: {
        fixed_amount: fixed,
        percent_per_month: pct,
        compounds,
      },
    });
    const sim = simulateLatePayment(syntheticOffer, emi, 1, months);

    return {
      headline: `Late Penalty (${months}m delay)`,
      formattedValue: `+${formatInr(sim.total_penalty_cost)} (Total due ${formatInr(sim.total_amount_due_for_missed)})`,
      formula: sim.formula_summary,
      toolResult: sim as unknown as Record<string, unknown>,
    };
  }

  if (name === 'simulate_prepayment') {
    const sanctioned = Math.max(1000, Number(args.sanctioned) || 50000);
    const emi = Math.max(100, Number(args.emi_amount) || 4800);
    const tenure = Math.max(2, Number(args.tenure_months) || 12);
    const month = Math.max(1, Number(args.prepay_at_month) || Math.floor(tenure / 2));
    const pct = Math.max(0, Number(args.foreclosure_penalty_percent) || 0);
    const flatFee = Math.max(0, Number(args.flat_foreclosure_fee) || 0);

    const syntheticOffer = validateOfferExtraction({
      amount_sanctioned: sanctioned,
      emi_amount: emi,
      tenure_months: tenure,
      prepayment_penalty_terms: {
        percent_of_outstanding: pct,
        flat_fee: flatFee,
        allowed: true,
      },
    });
    const flows = Array.from({ length: tenure }, () => emi);
    const sim = simulatePrepayment(syntheticOffer, sanctioned, flows, 12, month);

    return {
      headline: `Prepay at Month ${sim.prepay_at_month}`,
      formattedValue: `${formatInr(sim.foreclosure_fee)} fee · Net saved ${formatInr(sim.net_savings_after_penalty)}`,
      formula: sim.formula_summary,
      toolResult: sim as unknown as Record<string, unknown>,
    };
  }

  if (name === 'convert_to_shop_earnings') {
    const rupees = Math.max(0, Number(args.rupee_amount) || 0);
    const daily = Math.max(1, Number(args.daily_earnings) || defaultDailyEarnings);
    const units = calculateShopOwnerUnits(rupees, 0, rupees, daily);
    return {
      headline: `Shop-Owner Earnings (${formatInr(daily)}/day)`,
      formattedValue: `${units.emi_in_days.toFixed(1)} days of shop work`,
      formula: `${formatInr(rupees)} ÷ ${formatInr(daily)}/day = ${units.emi_in_days.toFixed(1)} days`,
      toolResult: { days_of_earnings: units.emi_in_days, daily_earnings: daily },
    };
  }

  // Default: calculate_true_apr
  const sanctioned = Math.max(1000, Number(args.sanctioned) || 50000);
  const netReceived =
    args.net_received !== undefined ? Number(args.net_received) : sanctioned;
  const emi = Math.max(100, Number(args.emi_amount) || 4700);
  const tenure = Math.max(1, Number(args.tenure_months) || 12);

  const syntheticOffer = validateOfferExtraction({
    amount_sanctioned: sanctioned,
    amount_received: netReceived,
    emi_amount: emi,
    tenure_months: tenure,
    stated_rate: args.stated_rate !== undefined ? Number(args.stated_rate) : null,
    rate_type: String(args.rate_type || 'unknown'),
  });
  const calc = calculateLoanAudit(syntheticOffer, {
    dailyEarnings: defaultDailyEarnings,
  });

  return {
    headline: 'True Reducing APR',
    formattedValue: `${calc.true_apr_nominal.toFixed(2)}% p.a. · Extra ${formatInr(calc.total_extra_cost)}`,
    formula: `Net ${formatInr(calc.net_disbursed)} vs ${calc.payment_count} × ${formatInr(calc.periodic_installment)} = ${formatInr(calc.total_repayment)}`,
    toolResult: {
      true_apr_percent: calc.true_apr_nominal,
      effective_annual_rate_percent: calc.effective_annual_rate,
      net_disbursed_inr: calc.net_disbursed,
      total_repayment_inr: calc.total_repayment,
      total_extra_cost_inr: calc.total_extra_cost,
    },
  };
}
