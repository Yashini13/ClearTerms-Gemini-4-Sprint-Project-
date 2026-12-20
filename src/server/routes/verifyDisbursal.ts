import { Router } from 'express';
import { verifyDisbursalDelta } from '../../shared/calculator';
import type { DisbursalProofExtraction } from '../../shared/types';
import { serverConfig } from '../config';
import { safeLog } from '../security/piiScrubber';
import { meteredRateLimiter } from '../security/rateLimiter';
import { verifyCounterReceipt } from '../security/sessionTicket';
import {
  UploadValidationError,
  validateImagePayload,
} from '../security/uploadValidator';
import { extractDisbursalProof } from '../services/extractor';

export const verifyDisbursalRouter = Router();

function extractAmountFromPlainSmsHeuristic(
  smsText: string
): DisbursalProofExtraction | null {
  // Deterministic regex fallback when Demo Mode is active or SMS text is pasted offline
  const normalized = smsText.replace(/(\d),(\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1$2');
  const match =
    /(?:INR|Rs\.?|₹)\s*([0-9]+(?:\.[0-9]{1,2})?)/i.exec(normalized) ||
    /credited\s+(?:by|with)?\s*(?:INR|Rs\.?|₹)?\s*([0-9]+(?:\.[0-9]{1,2})?)/i.exec(
      normalized
    );

  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const dateMatch = /\b(\d{1,2}[-/][A-Za-z0-9]{2,3}[-/]\d{2,4})\b/.exec(smsText);

  return {
    credited_amount: amount,
    credit_date: dateMatch ? dateMatch[1] : null,
    sender_or_bank: 'SMS Text Input',
    reference_id: null,
    visible_deduction_notes: [],
    confidence: 0.9,
  };
}

verifyDisbursalRouter.post(
  '/verify-disbursal',
  meteredRateLimiter,
  async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        expectedNetDisbursal?: number;
        actualCreditedManual?: number;
        imageBase64?: string;
        smsText?: string;
        receiptToken?: string;
      };

      let expectedNet = Number(body.expectedNetDisbursal || 0);
      let verifiedReceipt = undefined;

      if (typeof body.receiptToken === 'string' && body.receiptToken.trim()) {
        const receiptCheck = verifyCounterReceipt(body.receiptToken.trim());
        if (!receiptCheck.valid || !receiptCheck.payload) {
          res.status(400).json({
            error: receiptCheck.error || 'Invalid Counter Promise receipt token.',
          });
          return;
        }
        verifiedReceipt = receiptCheck.payload;
        expectedNet = receiptCheck.payload.promisedNetDisbursal;
      }

      if (!Number.isFinite(expectedNet) || expectedNet <= 0) {
        res.status(400).json({
          error: 'Please provide a positive promised net disbursal amount.',
        });
        return;
      }

      let disbursalProof: DisbursalProofExtraction;

      if (
        typeof body.actualCreditedManual === 'number' &&
        body.actualCreditedManual > 0 &&
        !body.imageBase64 &&
        !body.smsText
      ) {
        disbursalProof = {
          credited_amount: body.actualCreditedManual,
          credit_date: null,
          sender_or_bank: 'Manual Entry',
          reference_id: null,
          visible_deduction_notes: [],
          confidence: 1,
        };
      } else if (
        !serverConfig.hasGeminiKey &&
        typeof body.smsText === 'string' &&
        body.smsText.trim()
      ) {
        const parsedSms = extractAmountFromPlainSmsHeuristic(body.smsText);
        if (!parsedSms) {
          res.status(400).json({
            error:
              'Could not find a rupee credit amount in the SMS text. Enter the credited amount or configure GEMINI_API_KEY.',
          });
          return;
        }
        disbursalProof = parsedSms;
      } else {
        let imgBuf: Buffer | undefined;
        let imgMime: string | undefined;
        if (body.imageBase64) {
          const validated = validateImagePayload(body.imageBase64);
          imgBuf = validated.buffer;
          imgMime = validated.mimeType;
        }

        if (!imgBuf && (!body.smsText || !body.smsText.trim())) {
          res.status(400).json({
            error:
              'Upload a bank SMS/passbook screenshot, paste the SMS text, or enter the credited amount.',
          });
          return;
        }

        disbursalProof = await extractDisbursalProof({
          imageBuffer: imgBuf,
          mimeType: imgMime,
          smsText: body.smsText,
        });
      }

      if (
        disbursalProof.credited_amount === null ||
        disbursalProof.credited_amount <= 0
      ) {
        res.status(422).json({
          error:
            'Could not clearly read the credited rupee amount from the screenshot/SMS. Please retake a clearer screenshot or enter the amount manually.',
          disbursalProof,
        });
        return;
      }

      const checkResult = verifyDisbursalDelta(
        expectedNet,
        disbursalProof.credited_amount,
        {
          creditDate: disbursalProof.credit_date,
          referenceText: disbursalProof.reference_id,
        }
      );

      res.status(200).json({
        disbursalProof,
        checkResult,
        verifiedReceipt,
      });
    } catch (err) {
      if (err instanceof UploadValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      safeLog.error('verify_disbursal_error', {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({
        error: 'Unable to verify disbursal proof right now. Please try again.',
      });
    }
  }
);
