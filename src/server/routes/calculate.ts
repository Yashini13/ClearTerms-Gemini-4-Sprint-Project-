import { Router } from 'express';
import { calculateLoanAudit } from '../../shared/calculator';
import { evaluateOfferRules } from '../../shared/rulesEngine';
import { validateOfferExtraction } from '../../shared/schemas';
import { deterministicRateLimiter } from '../security/rateLimiter';

export const calculateRouter = Router();

calculateRouter.post('/calculate', deterministicRateLimiter, (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      extraction?: unknown;
      dailyEarnings?: number;
      lateCount?: number;
      lateMonths?: number;
      prepayMonth?: number;
    };

    if (!body.extraction || typeof body.extraction !== 'object') {
      res.status(400).json({ error: 'Missing extraction object in request body.' });
      return;
    }

    const sanitizedExtraction = validateOfferExtraction(body.extraction);
    const calculation = calculateLoanAudit(sanitizedExtraction, {
      dailyEarnings: body.dailyEarnings,
      lateMissedCount: body.lateCount,
      lateMonthsDelayed: body.lateMonths,
      prepayAtMonth: body.prepayMonth,
    });
    const { flags, overallRisk } = evaluateOfferRules(
      sanitizedExtraction,
      calculation
    );

    res.status(200).json({
      calculation,
      flags,
      overallRisk,
    });
  } catch {
    res.status(400).json({
      error: 'Invalid calculation parameters provided.',
    });
  }
});
