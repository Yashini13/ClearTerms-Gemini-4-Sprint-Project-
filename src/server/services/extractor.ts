import {
  DISBURSAL_EXTRACTION_SCHEMA,
  OFFER_EXTRACTION_SCHEMA,
  validateDisbursalExtraction,
  validateOfferExtraction,
} from '../../shared/schemas';
import type {
  DisbursalProofExtraction,
  OfferExtraction,
} from '../../shared/types';
import { serverConfig } from '../config';
import { getGenAiStandard, withExponentialBackoff } from './geminiClient';

const OFFER_EXTRACTION_SYSTEM_PROMPT = `You are ClearTerms Document Reader, a precise financial OCR and structure extractor for Indian loan offers (English, Hindi, and Marathi).
CRITICAL RULES:
1. Read ONLY what is printed or handwritten on the document. NEVER compute true APR, total repayment, or unstated numbers yourself.
2. If an interest rate is quoted per month (e.g. "1% per month flat" or "2% मासिक"), convert ONLY the stated nominal annual rate (e.g. 12 or 24) into stated_rate and set rate_type to "flat" (if flat/initial principal) or "reducing" (if reducing balance) or "unknown".
3. Populate normalized [ymin, xmin, ymax, xmax] bounding boxes on a 0 to 1000 scale for field_boxes, every item in fees[], late_fee_terms, prepayment_penalty_terms, penalty_clauses[], and predatory_clues[].
4. Detect predatory digital lending clues if present: contact/photo/SMS gallery access requirements, upfront fee transfer demands before disbursal, or repayment to personal UPI IDs.
5. Set has_kfs to true ONLY if an explicit Key Fact Statement (KFS) or all-inclusive APR is disclosed.
6. List any blurry, cut-off, or uncertain key fields inside unreadable_fields[] and score confidence from 0.0 to 1.0.`;

const DISBURSAL_EXTRACTION_SYSTEM_PROMPT = `You extract bank credit / loan disbursal details from an Indian bank SMS text, UPI notification, or passbook screenshot.
Read the exact credited rupee amount (credited_amount), date (credit_date), sender/bank name, reference ID, and any fee/deduction notes literally. Never guess missing amounts.`;

export async function extractLoanOffer(
  imageBuffer: Buffer,
  mimeType: string
): Promise<OfferExtraction> {
  const ai = getGenAiStandard();
  const base64Data = imageBuffer.toString('base64');

  const response = await withExponentialBackoff(
    () =>
      ai.models.generateContent({
        model: serverConfig.models.extraction,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: base64Data,
                  mimeType,
                },
              },
              {
                text: 'Extract all loan terms, fee items, penalty clauses, predatory clues, and 0-1000 normalized bounding boxes into JSON.',
              },
            ],
          },
        ],
        config: {
          systemInstruction: OFFER_EXTRACTION_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: OFFER_EXTRACTION_SCHEMA as unknown as Record<
            string,
            unknown
          >,
          temperature: 0.1,
        },
      }),
    { operationName: 'extractLoanOffer' }
  );

  const rawText = response.text ?? '{}';
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Failed to parse structured JSON from loan offer extraction.');
  }

  return validateOfferExtraction(parsed);
}

export async function extractDisbursalProof(params: {
  imageBuffer?: Buffer;
  mimeType?: string;
  smsText?: string;
}): Promise<DisbursalProofExtraction> {
  const ai = getGenAiStandard();

  const parts: Array<
    | { inlineData: { data: string; mimeType: string } }
    | { text: string }
  > = [];

  if (params.imageBuffer && params.mimeType) {
    parts.push({
      inlineData: {
        data: params.imageBuffer.toString('base64'),
        mimeType: params.mimeType,
      },
    });
  }

  if (params.smsText && params.smsText.trim()) {
    parts.push({
      text: `Bank SMS / Credit Text:\n${params.smsText.trim().slice(0, 2000)}`,
    });
  }

  parts.push({
    text: 'Extract the actual credited disbursal amount, date, bank/sender, reference, and any deduction notes.',
  });

  const response = await withExponentialBackoff(
    () =>
      ai.models.generateContent({
        model: serverConfig.models.extraction,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: DISBURSAL_EXTRACTION_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: DISBURSAL_EXTRACTION_SCHEMA as unknown as Record<
            string,
            unknown
          >,
          temperature: 0.1,
        },
      }),
    { operationName: 'extractDisbursalProof' }
  );

  const rawText = response.text ?? '{}';
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Failed to parse structured JSON from disbursal proof.');
  }

  return validateDisbursalExtraction(parsed);
}
