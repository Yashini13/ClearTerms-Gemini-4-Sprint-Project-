import { Router } from 'express';
import type { CounterPromiseReceiptPayload } from '../../shared/types';
import { deterministicRateLimiter } from '../security/rateLimiter';
import {
  signCounterReceipt,
  verifyCounterReceipt,
} from '../security/sessionTicket';

export const receiptRouter = Router();

receiptRouter.post('/receipt/sign', deterministicRateLimiter, (req, res) => {
  const body = (req.body ?? {}) as Partial<CounterPromiseReceiptPayload>;
  if (
    !body.offerHash ||
    typeof body.promisedNetDisbursal !== 'number' ||
    body.promisedNetDisbursal <= 0
  ) {
    res.status(400).json({
      error: 'offerHash and positive promisedNetDisbursal are required to sign a receipt.',
    });
    return;
  }

  const signed = signCounterReceipt({
    v: 1,
    offerHash: String(body.offerHash),
    lenderName: String(body.lenderName || 'Loan Offer'),
    sanctioned: Number(body.sanctioned || 0),
    promisedNetDisbursal: Number(body.promisedNetDisbursal),
    trueApr: Number(body.trueApr || 0),
    emi: Number(body.emi || 0),
    tenureMonths: Number(body.tenureMonths || 12),
    riskLevel:
      body.riskLevel === 'red' ||
      body.riskLevel === 'yellow' ||
      body.riskLevel === 'green'
        ? body.riskLevel
        : 'yellow',
    ts: Date.now(),
  });

  res.status(200).json(signed);
});

receiptRouter.post('/receipt/verify', deterministicRateLimiter, (req, res) => {
  const body = (req.body ?? {}) as { token?: string };
  const result = verifyCounterReceipt(String(body.token || ''));
  res.status(result.valid ? 200 : 400).json(result);
});
