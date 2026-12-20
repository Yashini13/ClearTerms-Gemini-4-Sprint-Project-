export interface SeededBenchmarkBand {
  id: string;
  categoryKey: string;
  labelEn: string;
  labelHi: string;
  labelMr: string;
  minAprPct: number;
  maxAprPct: number;
  typicalNoteEn: string;
}

export const IS_SEEDED_ILLUSTRATIVE_BENCHMARK_DATA = true as const;

export const SEEDED_APR_BENCHMARKS: readonly SeededBenchmarkBand[] = [
  {
    id: 'bank_gold_loan',
    categoryKey: 'benchmark.bank_gold_loan',
    labelEn: 'Bank Gold Loan',
    labelHi: 'बैंक गोल्ड लोन',
    labelMr: 'बँक सुवर्ण कर्ज (Gold Loan)',
    minAprPct: 9.0,
    maxAprPct: 13.5,
    typicalNoteEn: 'Secured against pledged gold jewellery; low upfront fees.',
  },
  {
    id: 'prime_personal_business',
    categoryKey: 'benchmark.prime_personal',
    labelEn: 'Bank / Co-op Small Business Loan',
    labelHi: 'बैंक / सहकारी छोटा व्यापार ऋण',
    labelMr: 'बँक / सहकारी लघु व्यवसाय कर्ज',
    minAprPct: 11.5,
    maxAprPct: 18.0,
    typicalNoteEn: 'Reducing-balance interest with Key Fact Statement (KFS).',
  },
  {
    id: 'regulated_mfi_nbfc',
    categoryKey: 'benchmark.regulated_mfi',
    labelEn: 'Regulated NBFC / Microfinance Loan',
    labelHi: 'पंजीकृत NBFC / माइक्रोफाइनेंस ऋण',
    labelMr: 'नोंदणीकृत NBFC / मायक्रोफायनान्स कर्ज',
    minAprPct: 18.0,
    maxAprPct: 26.0,
    typicalNoteEn: 'Unsecured micro-credit; check upfront insurance bundling.',
  },
  {
    id: 'high_cost_bnpl_card',
    categoryKey: 'benchmark.high_cost_bnpl',
    labelEn: 'Credit Card / High-Cost Counter BNPL',
    labelHi: 'क्रेडिट कार्ड / महंगा काउंटर BNPL EMI',
    labelMr: 'क्रेडिट कार्ड / महागडे काउंटर BNPL EMI',
    minAprPct: 28.0,
    maxAprPct: 44.0,
    typicalNoteEn: 'Often quoted as low monthly flat rates hiding high APR.',
  },
] as const;
