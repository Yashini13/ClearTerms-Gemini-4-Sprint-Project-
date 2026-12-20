export interface TranslationDictionary {
  brandTagline: string;
  navScan: string;
  navLive: string;
  navCheck: string;
  navHistory: string;
  demoModeLabel: string;
  demoModeActiveHint: string;
  savedOnDevice: string;
  signInGoogle: string;
  signOut: string;

  // Scan / Home Entry
  heroTitle: string;
  heroSubtitle: string;
  ctaPhotographOffer: string;
  ctaUploadImage: string;
  ctaAskLiveAdvisor: string;
  sampleSectionTitle: string;
  sampleSectionSub: string;
  stage1Reading: string;
  stage2Math: string;
  stage3Rules: string;
  stage4Verdict: string;

  // Verdict & Audit
  riskRedHeadline: string;
  riskYellowHeadline: string;
  riskGreenHeadline: string;
  mathVerifiedBadge: string;
  mathVerifiedHint: string;
  listenAloud: string;
  stopAudio: string;
  loadingAudio: string;
  scanAnotherOffer: string;
  saveScan: string;
  savedToast: string;
  checkDisbursalCta: string;
  askLiveAboutOfferCta: string;
  saveCounterReceiptQr: string;

  // Advertised vs Real Card
  advVsRealTitle: string;
  theySayLabel: string;
  youReallyPayLabel: string;
  flatTrapCallout: string;
  aprMismatchCallout: string;
  sanctionedLabel: string;
  inHandCashLabel: string;
  monthlyEmiLabel: string;
  totalRepaymentLabel: string;
  totalExtraCostLabel: string;
  tapAnyFigureHint: string;

  // Evidence & Working Trail
  evidencePhotoTitle: string;
  lowConfidencePrompt: string;
  workingTrailTitle: string;
  editScannedValues: string;
  editedByYouBadge: string;
  resetScannedValues: string;

  // Shop-Owner Units & What-If Simulators
  shopUnitsTitle: string;
  dailyEarningsLabel: string;
  emiTakesDays: string;
  upfrontTakesDays: string;
  extraTakesDays: string;
  whatIfTitle: string;
  whatIfLateTab: string;
  whatIfPrepayTab: string;
  missedEmisLabel: string;
  monthsDelayedLabel: string;
  prepayAtMonthLabel: string;
  lockInWarning: string;

  // Warnings, 1930 Helpline & Ask the Lender
  warningsSectionTitle: string;
  helpline1930Title: string;
  helpline1930Body: string;
  call1930Btn: string;
  askLenderTitle: string;
  copyBtn: string;
  copiedBtn: string;

  // Live Counter Advisor
  liveTitle: string;
  liveSubtitle: string;
  startLiveBtn: string;
  stopLiveBtn: string;
  snapPageBtn: string;
  visionGovStatsLabel: string;
  contextSeededBanner: string;
  fallbackRecordTitle: string;
  holdOrTapRecordBtn: string;
  stopAndAskBtn: string;

  // Post-Disbursal Check
  disbursalTitle: string;
  disbursalSubtitle: string;
  selectSavedScanLabel: string;
  promisedNetLabel: string;
  uploadSmsScreenshotBtn: string;
  pasteSmsPlaceholder: string;
  verifyReceiptQrLabel: string;
  runDisbursalCheckBtn: string;
  mismatchFoundHeadline: string;
  disbursalMatchesHeadline: string;

  // History & Benchmarks
  historyTitle: string;
  filterAll: string;
  noSavedScans: string;
  benchmarkTitle: string;
  benchmarkSeededNotice: string;

  // Footer & System Banners
  offlineBanner: string;
  installAppBtn: string;
  footerDisclaimer: string;
}

export const EN_IN_COPY: TranslationDictionary = {
  brandTagline: 'Know the real cost of your loan.',
  navScan: 'Scan',
  navLive: 'Live',
  navCheck: 'Check',
  navHistory: 'History',
  demoModeLabel: 'Demo Mode',
  demoModeActiveHint: 'Zero-API cached demo active',
  savedOnDevice: 'Saved on device',
  signInGoogle: 'Sign in',
  signOut: 'Sign out',

  heroTitle: 'Decode any loan or EMI offer in seconds.',
  heroSubtitle:
    'Photograph an offer in English, Hindi, or Marathi. AI reads the paper; deterministic code calculates the true APR, hidden deductions, and penalties.',
  ctaPhotographOffer: 'Photograph Loan Offer',
  ctaUploadImage: 'Upload Screenshot / Photo',
  ctaAskLiveAdvisor: 'Live Counter Voice Advisor',
  sampleSectionTitle: 'Try Instant Sample Offers (Zero API Quota)',
  sampleSectionSub:
    '4 fictional counter offers with ground-truth math and bounding-box evidence:',
  stage1Reading: 'Reading loan paper & fine print...',
  stage2Math: 'Solving deterministic reducing-balance APR...',
  stage3Rules: 'Checking fee thresholds & warning signs...',
  stage4Verdict: 'Verifying explanation via NumericGuard...',

  riskRedHeadline: 'Warning Signs Found',
  riskYellowHeadline: 'Check Terms Before Signing',
  riskGreenHeadline: 'Terms Look Clear & Consistent',
  mathVerifiedBadge: 'Math-Verified',
  mathVerifiedHint:
    'Every rupee and percentage in this explanation was verified against deterministic code calculations.',
  listenAloud: 'Listen Aloud',
  stopAudio: 'Stop Audio',
  loadingAudio: 'Preparing Voice...',
  scanAnotherOffer: 'Scan New Offer',
  saveScan: 'Save to History',
  savedToast: 'Saved',
  checkDisbursalCta: 'Verify Bank Credit SMS',
  askLiveAboutOfferCta: 'Ask Live Voice Advisor',
  saveCounterReceiptQr: 'Counter Promise Receipt (QR)',

  advVsRealTitle: 'Advertised Rate vs. Real Cost',
  theySayLabel: 'What Paper Advertises',
  youReallyPayLabel: 'True Reducing APR',
  flatTrapCallout:
    'Flat-rate warning sign: interest is charged on the full initial loan even as you pay principal back monthly.',
  aprMismatchCallout:
    'APR mismatch warning sign: printed APR differs from recomputed cash-flow APR.',
  sanctionedLabel: 'Sanctioned Loan Amount',
  inHandCashLabel: 'Actual Cash In Hand (Day 1)',
  monthlyEmiLabel: 'Periodic Installment (EMI)',
  totalRepaymentLabel: 'Total Amount You Repay',
  totalExtraCostLabel: 'Total Extra Cost Above Cash Received',
  tapAnyFigureHint:
    'Tap any row to highlight its source line on the offer image and view the exact formula.',

  evidencePhotoTitle: 'Offer Evidence & Bounding Boxes',
  lowConfidencePrompt:
    'Some fields looked blurry. Please check the extracted figures below or retake a clearer photo in bright light.',
  workingTrailTitle: 'Show Your Working & Verify OCR Fields',
  editScannedValues: 'Correct Extracted Figures',
  editedByYouBadge: 'Edited by you · Recomputed locally',
  resetScannedValues: 'Reset to Scanned Values',

  shopUnitsTitle: 'In Shop-Owner Daily Earnings',
  dailyEarningsLabel: 'Your daily net shop earnings (₹/day)',
  emiTakesDays: 'days of earnings per installment',
  upfrontTakesDays: 'days deducted upfront on Day 1',
  extraTakesDays: 'total days of earnings in extra cost',
  whatIfTitle: 'Instant What-If Calculator (Zero AI)',
  whatIfLateTab: 'If I Miss / Delay an EMI',
  whatIfPrepayTab: 'If I Prepay / Close Early',
  missedEmisLabel: 'Missed Installments',
  monthsDelayedLabel: 'Months Delayed',
  prepayAtMonthLabel: 'Close Loan at Month',
  lockInWarning: 'Within lock-in period: early closure restricted by lender terms.',

  warningsSectionTitle: 'Detected Warning Signs & Policy Checks',
  helpline1930Title: 'Predatory Digital Lending Warning Sign',
  helpline1930Body:
    'Regulated lenders do not demand Contacts/Photo Gallery access, advance fee transfers before disbursal, or repayment to personal UPI handles. Verify the lender on RBI Sachet and call 1930 if pressured.',
  call1930Btn: 'Call 1930 Cybercrime Helpline',
  askLenderTitle: '3 Questions to Ask at the Counter Before Signing',
  copyBtn: 'Copy',
  copiedBtn: 'Copied',

  liveTitle: 'Friend at the Counter (Live Camera + Voice)',
  liveSubtitle:
    'Point your camera at the loan paper and ask in Marathi, Hindi, or English — e.g., "What if I am late once?"',
  startLiveBtn: 'Start Live Voice & Camera',
  stopLiveBtn: 'End Live Session',
  snapPageBtn: 'Snap Current Page',
  visionGovStatsLabel: 'VisionGovernor token savings',
  contextSeededBanner: 'Active scanned offer loaded into Live Advisor memory',
  fallbackRecordTitle: 'Weak network? Ask via Tap-to-Record Voice Fallback',
  holdOrTapRecordBtn: 'Record Voice Question',
  stopAndAskBtn: 'Stop & Calculate Answer',

  disbursalTitle: 'Did They Keep Their Word? (Post-Disbursal Check)',
  disbursalSubtitle:
    'Compare the net cash promised at the counter against your actual bank credit SMS or passbook entry.',
  selectSavedScanLabel: 'Link to a saved offer (optional)',
  promisedNetLabel: 'Promised Net Cash In Hand (₹)',
  uploadSmsScreenshotBtn: 'Upload SMS / Passbook Screenshot',
  pasteSmsPlaceholder:
    'Or paste bank credit SMS text here (e.g., "Acct XX12 credited with Rs. 44,250 on 19-Dec...")',
  verifyReceiptQrLabel: 'Counter Promise Receipt Token (optional)',
  runDisbursalCheckBtn: 'Verify Disbursed Amount',
  mismatchFoundHeadline: 'Undisclosed Deduction Mismatch Detected',
  disbursalMatchesHeadline: 'Credited Amount Matches Promised Net Disbursal',

  historyTitle: 'Saved Loan Audits & Fair-Rate Context',
  filterAll: 'All Scans',
  noSavedScans:
    'No saved audits yet. Scan an offer or open a sample above and tap "Save to History".',
  benchmarkTitle: 'Typical Indian Borrower APR Reference Ranges',
  benchmarkSeededNotice:
    'Illustrative Seeded Reference Data Only — actual regulated rates vary by borrower profile, collateral, and tenure.',

  offlineBanner:
    'You are offline. Sample offers, saved history, and deterministic calculators remain available.',
  installAppBtn: 'Install ClearTerms App',
  footerDisclaimer:
    'Informational reading and mathematical calculation aid only. ClearTerms highlights warning signs and APR mismatches — it never judges legality and does not provide financial or legal advice.',
};
