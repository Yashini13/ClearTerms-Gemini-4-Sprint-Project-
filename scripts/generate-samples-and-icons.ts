import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ICONS_DIR = path.join(ROOT_DIR, 'public', 'icons');
const SAMPLES_DIR = path.join(ROOT_DIR, 'public', 'samples');

// --- Deterministic Pure-TS PNG Encoder (Zero Native C++ Dependencies) ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const rawScanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(
      rawScanlines,
      rowStart + 1
    );
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderBrandIconPng(size: number, maskable: boolean): Buffer {
  const rgba = new Uint8Array(size * size * 4);
  const bg = [0x1e, 0x3a, 0x5f, 0xff]; // #1E3A5F
  const white = [0xff, 0xff, 0xff, 0xff];
  const teal = [0x0f, 0x76, 0x6e, 0xff]; // #0F766E
  const cornerRadius = maskable ? 0 : Math.round(size * 0.18);

  const setPixel = (x: number, y: number, color: number[]) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    rgba[idx] = color[0];
    rgba[idx + 1] = color[1];
    rgba[idx + 2] = color[2];
    rgba[idx + 3] = color[3];
  };

  const insideRoundedRect = (
    x: number,
    y: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r: number
  ): boolean => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    if (r <= 0) return true;
    const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x;
    const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y;
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  };

  // Fill background
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (insideRoundedRect(x, y, 0, 0, size - 1, size - 1, cornerRadius)) {
        setPixel(x, y, bg);
      }
    }
  }

  // Safe-zone document sheet (strictly inside central 64% so >15% padding on all sides)
  const pad = maskable ? 0.22 : 0.18;
  const docX0 = Math.round(size * (pad + 0.04));
  const docX1 = Math.round(size * (1 - pad - 0.04));
  const docY0 = Math.round(size * pad);
  const docY1 = Math.round(size * (1 - pad));
  const docR = Math.max(4, Math.round(size * 0.05));

  for (let y = docY0; y <= docY1; y++) {
    for (let x = docX0; x <= docX1; x++) {
      if (insideRoundedRect(x, y, docX0, docY0, docX1, docY1, docR)) {
        setPixel(x, y, white);
      }
    }
  }

  // Document text bars (#1E3A5F) + ClearTerms verified bar (#0F766E)
  const drawBar = (
    rx0: number,
    ry0: number,
    rx1: number,
    ry1: number,
    color: number[]
  ) => {
    const x0 = Math.round(docX0 + (docX1 - docX0) * rx0);
    const x1 = Math.round(docX0 + (docX1 - docX0) * rx1);
    const y0 = Math.round(docY0 + (docY1 - docY0) * ry0);
    const y1 = Math.round(docY0 + (docY1 - docY0) * ry1);
    const r = Math.max(2, Math.round((y1 - y0) * 0.45));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (insideRoundedRect(x, y, x0, y0, x1, y1, r)) {
          setPixel(x, y, color);
        }
      }
    }
  };

  drawBar(0.16, 0.18, 0.62, 0.27, bg);
  drawBar(0.16, 0.36, 0.84, 0.44, bg);
  drawBar(0.16, 0.52, 0.76, 0.60, bg);
  drawBar(0.16, 0.70, 0.84, 0.81, teal);

  return encodeRgbaPng(size, size, rgba);
}

// --- 4 Synthetic Sample Loan Offer Documents (800x1000 Exact Grid) ---
// Note on normalized [ymin, xmin, ymax, xmax] (0-1000 scale):
//   ymin = y_px, ymax = y_end_px
//   xmin = round(x_px / 800 * 1000), xmax = round(x_end_px / 800 * 1000)

const SAMPLE_1_EN_FLAT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <rect width="800" height="1000" fill="#FCFBF7"/>
  <rect x="32" y="28" width="736" height="944" rx="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
  <rect x="32" y="28" width="736" height="40" rx="8" fill="#FEF2F2"/>
  <text x="400" y="54" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#991B1B">SAMPLE ILLUSTRATIVE LOAN OFFER — FICTIONAL LENDER FOR DEMO ONLY</text>

  <!-- Header y: 85..155 -->
  <text x="64" y="116" font-family="sans-serif" font-size="28" font-weight="800" fill="#0F172A">QuickKhata Merchant Finance</text>
  <text x="64" y="142" font-family="sans-serif" font-size="14" fill="#475569">Fictional NBFC Demo Offer Sheet · Ref: QK-DEMO-2026-01 · Counter Instant Credit</text>
  <line x1="64" y1="164" x2="736" y2="164" stroke="#E2E8F0" stroke-width="2"/>

  <!-- Headline Advertised Rate Banner y: 180..250, x: 64..736 -> norm [180, 80, 250, 920] -->
  <rect x="64" y="180" width="672" height="70" rx="6" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="84" y="210" font-family="sans-serif" font-size="14" font-weight="600" fill="#1E3A8A">SPECIAL COUNTER RATE OFFER</text>
  <text x="84" y="236" font-family="monospace" font-size="22" font-weight="700" fill="#1E3A8A">Interest Rate: Only 1.00% per month (12.00% p.a. Flat Rate)</text>

  <!-- Core Loan Table -->
  <!-- Row 1 Sanctioned Amount: y 275..325, x 64..736 -> norm [275, 80, 325, 920] -->
  <rect x="64" y="275" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="306" font-family="sans-serif" font-size="16" fill="#334155">1. Loan Amount Sanctioned (Principal)</text>
  <text x="716" y="306" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 1,00,000</text>

  <!-- Row 2 Upfront Processing Fee: y 325..375, x 64..736 -> norm [325, 80, 375, 920] -->
  <rect x="64" y="325" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="356" font-family="sans-serif" font-size="16" fill="#334155">2. Processing &amp; Documentation Fee (Deducted Upfront)</text>
  <text x="716" y="356" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#B45309">Rs. 2,000 (2.0%)</text>

  <!-- Row 3 Net Disbursed: y 375..425, x 64..736 -> norm [375, 80, 425, 920] -->
  <rect x="64" y="375" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="406" font-family="sans-serif" font-size="16" fill="#334155">3. Net Cash Disbursed to Bank Account</text>
  <text x="716" y="406" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 98,000</text>

  <!-- Row 4 Tenure: y 425..475, x 64..736 -> norm [425, 80, 475, 920] -->
  <rect x="64" y="425" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="456" font-family="sans-serif" font-size="16" fill="#334155">4. Repayment Tenure</text>
  <text x="716" y="456" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">12 Months (Monthly EMI)</text>

  <!-- Row 5 Monthly EMI: y 475..525, x 64..736 -> norm [475, 80, 525, 920] -->
  <rect x="64" y="475" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="506" font-family="sans-serif" font-size="16" fill="#334155">5. Monthly Installment (EMI = Principal/12 + 1% Flat Interest)</text>
  <text x="716" y="506" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 9,333 / month</text>

  <!-- Fine Print Section -->
  <text x="64" y="572" font-family="sans-serif" font-size="16" font-weight="700" fill="#0F172A">Terms, Charges &amp; Fine Print:</text>

  <!-- Late Fee Box: y 590..650, x 64..736 -> norm [590, 80, 650, 920] -->
  <rect x="64" y="590" width="672" height="60" rx="4" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="80" y="616" font-family="sans-serif" font-size="14" fill="#334155">• Late Payment Charge: Rs. 600 flat bounce charge + 2.0% simple monthly overdue interest</text>
  <text x="80" y="638" font-family="sans-serif" font-size="14" fill="#334155">  if EMI is unpaid past 3 grace days.</text>

  <!-- Prepayment Box: y 665..725, x 64..736 -> norm [665, 80, 725, 920] -->
  <rect x="64" y="665" width="672" height="60" rx="4" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="80" y="691" font-family="sans-serif" font-size="14" fill="#334155">• Early Foreclosure / Prepayment Charge: 3.0% on outstanding principal if closed before</text>
  <text x="80" y="713" font-family="sans-serif" font-size="14" fill="#334155">  month 12 (minimum lock-in: 3 months).</text>

  <!-- Missing APR / Flat Calculation Note: y 740..800, x 64..736 -> norm [740, 80, 800, 920] -->
  <rect x="64" y="740" width="672" height="60" rx="4" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="80" y="766" font-family="sans-serif" font-size="13" fill="#475569">• Interest is calculated on the entire initial sanctioned amount of Rs. 1,00,000 for all 12 months.</text>
  <text x="80" y="788" font-family="sans-serif" font-size="13" fill="#475569">• Annualized Reducing Percentage Rate (APR / KFS): Not separately stated on counter slip.</text>

  <text x="64" y="936" font-family="sans-serif" font-size="12" fill="#64748B">Fictional Sample Offer #1 (English Flat-Rate Trap) · Generated for ClearTerms Audit Verification</text>
</svg>`;

const SAMPLE_2_HI_FEES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <rect width="800" height="1000" fill="#FCFBF7"/>
  <rect x="32" y="28" width="736" height="944" rx="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
  <rect x="32" y="28" width="736" height="40" rx="8" fill="#FEF2F2"/>
  <text x="400" y="54" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#991B1B">SAMPLE ILLUSTRATIVE LOAN OFFER — केवल डेमो हेतु काल्पनिक ऋण पत्र</text>

  <text x="64" y="116" font-family="sans-serif" font-size="28" font-weight="800" fill="#0F172A">प्रगति माइक्रोफाइनेंस (Pragati Microfinance)</text>
  <text x="64" y="142" font-family="sans-serif" font-size="14" fill="#475569">दुकानदार त्वरित व्यापार ऋण पत्र · संदर्भ: PMF-DEMO-HI-02 (Fictional Sample)</text>
  <line x1="64" y1="164" x2="736" y2="164" stroke="#E2E8F0" stroke-width="2"/>

  <!-- Stated Rate Banner: y 180..240 -> norm [180, 80, 240, 920] -->
  <rect x="64" y="180" width="672" height="60" rx="6" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="84" y="216" font-family="sans-serif" font-size="20" font-weight="700" fill="#1E3A8A">घोषित ब्याज दर (Advertised Rate): 14.00% वार्षिक (फ्लैट)</text>

  <!-- Row 1 Sanctioned: y 260..310 -> norm [260, 80, 310, 920] -->
  <rect x="64" y="260" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="291" font-family="sans-serif" font-size="16" fill="#334155">1. स्वीकृत ऋण राशि (Sanctioned Loan Amount)</text>
  <text x="716" y="291" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 50,000</text>

  <!-- Row 2 Processing Fee: y 310..360 -> norm [310, 80, 360, 920] -->
  <rect x="64" y="310" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="341" font-family="sans-serif" font-size="16" fill="#334155">2. प्रोसेसिंग एवं फाइल शुल्क (अग्रिम कटौती / Deducted Upfront)</text>
  <text x="716" y="341" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#B91C1C">Rs. 2,500 (5.0%)</text>

  <!-- Row 3 Bundled Insurance: y 360..410 -> norm [360, 80, 410, 920] -->
  <rect x="64" y="360" width="672" height="50" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="84" y="391" font-family="sans-serif" font-size="16" fill="#334155">3. अनिवार्य ऋण सुरक्षा बीमा प्रीमियम (Mandatory Insurance Upfront)</text>
  <text x="716" y="391" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#B91C1C">Rs. 1,750 (3.5%)</text>

  <!-- Row 4 Net Received: y 410..460 -> norm [410, 80, 460, 920] -->
  <rect x="64" y="410" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="441" font-family="sans-serif" font-size="16" fill="#334155">4. खाते में प्राप्त शुद्ध राशि (Net Disbursed Amount)</text>
  <text x="716" y="441" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 45,750</text>

  <!-- Row 5 Tenure & EMI: y 460..515 -> norm [460, 80, 515, 920] -->
  <rect x="64" y="460" width="672" height="55" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="493" font-family="sans-serif" font-size="16" fill="#334155">5. अवधि एवं मासिक किस्त (12 महीने · मासिक EMI)</text>
  <text x="716" y="493" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 4,750 x 12</text>

  <text x="64" y="558" font-family="sans-serif" font-size="16" font-weight="700" fill="#0F172A">मुख्य शर्तें और दंड नियम (Fine Print):</text>

  <!-- Compounding Late Fee Clause: y 575..645 -> norm [575, 80, 645, 920] -->
  <rect x="64" y="575" width="672" height="70" rx="4" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="80" y="603" font-family="sans-serif" font-size="14" font-weight="600" fill="#991B1B">• विलंब दंड (Compounding Late Penalty): किस्त चूकने पर Rs. 500 शुल्क + बकाया राशि पर</text>
  <text x="80" y="628" font-family="sans-serif" font-size="14" fill="#991B1B">  4.0% प्रतिमाह चक्रवृद्धि ब्याज (compounded monthly) हर माह जुड़ता जाएगा।</text>

  <!-- Predatory App Permissions Clue: y 660..730 -> norm [660, 80, 730, 920] -->
  <rect x="64" y="660" width="672" height="70" rx="4" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="80" y="688" font-family="sans-serif" font-size="14" font-weight="600" fill="#991B1B">• ऐप अनुमति शर्त: ऋण सक्रिय करने हेतु मोबाइल कॉन्टैक्ट्स, फोटो गैलरी और SMS पढ़ने की</text>
  <text x="80" y="713" font-family="sans-serif" font-size="14" fill="#991B1B">  स्थायी अनुमति देना अनिवार्य है। (Mandatory Contacts, Gallery &amp; SMS access)</text>

  <text x="64" y="936" font-family="sans-serif" font-size="12" fill="#64748B">Fictional Sample Offer #2 (Hindi Upfront Deductions + Compounding Fee + App Clue)</text>
</svg>`;

const SAMPLE_3_MR_PREPAY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <rect width="800" height="1000" fill="#FCFBF7"/>
  <rect x="32" y="28" width="736" height="944" rx="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
  <rect x="32" y="28" width="736" height="40" rx="8" fill="#FEF2F2"/>
  <text x="400" y="54" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#991B1B">SAMPLE ILLUSTRATIVE LOAN OFFER — केवळ डेमोसाठी काल्पनिक कर्ज पत्र</text>

  <text x="64" y="116" font-family="sans-serif" font-size="28" font-weight="800" fill="#0F172A">सह्याद्री पे-लेटर फायनान्स (Sahyadri Pay-Later)</text>
  <text x="64" y="142" font-family="sans-serif" font-size="14" fill="#475569">व्यापारी उपकरण व किराणा भांडवल कर्ज · क्र.: SPL-DEMO-MR-03 (Fictional Sample)</text>
  <line x1="64" y1="164" x2="736" y2="164" stroke="#E2E8F0" stroke-width="2"/>

  <!-- Stated Rate Banner: y 180..240 -> norm [180, 80, 240, 920] -->
  <rect x="64" y="180" width="672" height="60" rx="6" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="84" y="216" font-family="sans-serif" font-size="20" font-weight="700" fill="#1E3A8A">जाहीर व्याजदर (Stated Rate): 15.00% प्रतिवर्ष · KFS APR: नमूद नाही</text>

  <!-- Row 1 Sanctioned: y 260..310 -> norm [260, 80, 310, 920] -->
  <rect x="64" y="260" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="291" font-family="sans-serif" font-size="16" fill="#334155">1. मंजूर कर्ज रक्कम (Sanctioned Amount)</text>
  <text x="716" y="291" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 60,000</text>

  <!-- Row 2 Upfront Fee: y 310..360 -> norm [310, 80, 360, 920] -->
  <rect x="64" y="310" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="341" font-family="sans-serif" font-size="16" fill="#334155">2. प्रक्रिया व कागदपत्र शुल्क (प्रथम कपात / Upfront Deduction)</text>
  <text x="716" y="341" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#B45309">Rs. 2,100 (3.5%)</text>

  <!-- Row 3 Net Received: y 360..410 -> norm [360, 80, 410, 920] -->
  <rect x="64" y="360" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="391" font-family="sans-serif" font-size="16" fill="#334155">3. प्रत्यक्ष हातात मिळणारी रक्कम (Net Received)</text>
  <text x="716" y="391" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 57,900</text>

  <!-- Row 4 Tenure: y 410..460 -> norm [410, 80, 460, 920] -->
  <rect x="64" y="410" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="441" font-family="sans-serif" font-size="16" fill="#334155">4. परतफेड कालावधी (Tenure)</text>
  <text x="716" y="441" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">18 महिने (18 Months)</text>

  <!-- Row 5 EMI: y 460..515 -> norm [460, 80, 515, 920] -->
  <rect x="64" y="460" width="672" height="55" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="493" font-family="sans-serif" font-size="16" fill="#334155">5. मासिक हप्ता (Monthly EMI)</text>
  <text x="716" y="493" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 4,100 / महिना</text>

  <text x="64" y="558" font-family="sans-serif" font-size="16" font-weight="700" fill="#0F172A">महत्त्वाच्या अटी व दंड (Terms &amp; Penalties):</text>

  <!-- Prepayment Penalty Trap Box: y 575..660 -> norm [575, 80, 660, 920] -->
  <rect x="64" y="575" width="672" height="85" rx="4" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="80" y="604" font-family="sans-serif" font-size="14" font-weight="700" fill="#991B1B">• मुदतपूर्व परतफेड दंड (Early Prepayment / Foreclosure Penalty):</text>
  <text x="80" y="628" font-family="sans-serif" font-size="14" fill="#991B1B">  पहिले 6 महिने कर्ज बंद करता येणार नाही (6-month lock-in). त्यानंतर मुदतपूर्व बंद केल्यास</text>
  <text x="80" y="650" font-family="sans-serif" font-size="14" fill="#991B1B">  उर्वरित मुद्दलावर 5.0% दंड + Rs. 1,000 क्लोजर शुल्क आकारले जाईल.</text>

  <!-- Late Fee Box: y 675..735 -> norm [675, 80, 735, 920] -->
  <rect x="64" y="675" width="672" height="60" rx="4" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="80" y="702" font-family="sans-serif" font-size="14" fill="#334155">• उशिरा हप्ता दंड: देय तारखेनंतर 3 दिवसांनी Rs. 450 प्रति हप्ता विलंब शुल्क (साधे व्याज).</text>
  <text x="80" y="724" font-family="sans-serif" font-size="13" fill="#475569">• वार्षिक प्रभावी व्याजदर (APR / KFS पत्रक): उपलब्ध नाही.</text>

  <text x="64" y="936" font-family="sans-serif" font-size="12" fill="#64748B">Fictional Sample Offer #3 (Marathi Prepayment Lock-In &amp; 5% Foreclosure Penalty)</text>
</svg>`;

const SAMPLE_4_EN_FAIR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <rect width="800" height="1000" fill="#FCFBF7"/>
  <rect x="32" y="28" width="736" height="944" rx="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
  <rect x="32" y="28" width="736" height="40" rx="8" fill="#F0FDFA"/>
  <text x="400" y="54" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F766E">SAMPLE ILLUSTRATIVE KEY FACT STATEMENT (KFS) — FICTIONAL FAIR LENDER</text>

  <text x="64" y="116" font-family="sans-serif" font-size="28" font-weight="800" fill="#0F172A">JanSeva Co-op Credit Society</text>
  <text x="64" y="142" font-family="sans-serif" font-size="14" fill="#475569">Key Fact Statement (KFS) · Small Shop Working Capital · Ref: JSCC-DEMO-04</text>
  <line x1="64" y1="164" x2="736" y2="164" stroke="#E2E8F0" stroke-width="2"/>

  <!-- Stated Rate & KFS APR Banner: y 180..245 -> norm [180, 80, 245, 920] -->
  <rect x="64" y="180" width="672" height="65" rx="6" fill="#F0FDFA" stroke="#99F6E4"/>
  <text x="84" y="208" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F766E">Interest Rate: 12.50% p.a. (Reducing Balance Method)</text>
  <text x="84" y="233" font-family="monospace" font-size="17" font-weight="700" fill="#0F172A">All-Inclusive Annual Percentage Rate (APR): 14.37% p.a.</text>

  <!-- Row 1 Sanctioned: y 265..315 -> norm [265, 80, 315, 920] -->
  <rect x="64" y="265" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="296" font-family="sans-serif" font-size="16" fill="#334155">1. Loan Amount Sanctioned</text>
  <text x="716" y="296" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 80,000</text>

  <!-- Row 2 Processing Fee: y 315..365 -> norm [315, 80, 365, 920] -->
  <rect x="64" y="315" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="346" font-family="sans-serif" font-size="16" fill="#334155">2. One-Time Processing Fee (1.0% Deducted Upfront, No Insurance Bundled)</text>
  <text x="716" y="346" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F766E">Rs. 800 (1.0%)</text>

  <!-- Row 3 Net Disbursed: y 365..415 -> norm [365, 80, 415, 920] -->
  <rect x="64" y="365" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="396" font-family="sans-serif" font-size="16" fill="#334155">3. Net Cash Disbursed to Borrower Account</text>
  <text x="716" y="396" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 79,200</text>

  <!-- Row 4 Tenure: y 415..465 -> norm [415, 80, 465, 920] -->
  <rect x="64" y="415" width="672" height="50" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="84" y="446" font-family="sans-serif" font-size="16" fill="#334155">4. Tenure &amp; Repayment Frequency</text>
  <text x="716" y="446" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">12 Months (Monthly)</text>

  <!-- Row 5 Monthly EMI: y 465..515 -> norm [465, 80, 515, 920] -->
  <rect x="64" y="465" width="672" height="50" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="84" y="496" font-family="sans-serif" font-size="16" fill="#334155">5. Monthly Reducing-Balance EMI</text>
  <text x="716" y="496" text-anchor="end" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Rs. 7,126 / month</text>

  <text x="64" y="562" font-family="sans-serif" font-size="16" font-weight="700" fill="#0F172A">Transparent Borrower Protections (Key Fact Statement):</text>

  <!-- Zero Prepayment Box: y 580..635 -> norm [580, 80, 635, 920] -->
  <rect x="64" y="580" width="672" height="55" rx="4" fill="#F0FDFA" stroke="#99F6E4"/>
  <text x="80" y="613" font-family="sans-serif" font-size="14" font-weight="600" fill="#0F766E">• Prepayment / Foreclosure Penalty: NIL (Rs. 0). Prepay anytime without lock-in.</text>

  <!-- Modest Non-Compounding Late Fee Box: y 650..705 -> norm [650, 80, 705, 920] -->
  <rect x="64" y="650" width="672" height="55" rx="4" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="80" y="683" font-family="sans-serif" font-size="14" fill="#334155">• Late Payment Charge: Rs. 250 fixed fee after 5 grace days (non-compounding).</text>

  <text x="64" y="936" font-family="sans-serif" font-size="12" fill="#64748B">Fictional Sample Offer #4 (English Transparent KFS Green Control Offer)</text>
</svg>`;

export function generateAllAssets(): void {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
  fs.mkdirSync(SAMPLES_DIR, { recursive: true });

  const icons: Array<{ file: string; size: number; maskable: boolean }> = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-maskable-512.png', size: 512, maskable: true },
    { file: 'apple-touch-icon.png', size: 180, maskable: true },
  ];

  for (const icon of icons) {
    const buf = renderBrandIconPng(icon.size, icon.maskable);
    fs.writeFileSync(path.join(ICONS_DIR, icon.file), buf);
  }

  const samples: Array<{ file: string; svg: string }> = [
    { file: 'sample-1-en-flat.svg', svg: SAMPLE_1_EN_FLAT_SVG },
    { file: 'sample-2-hi-fees.svg', svg: SAMPLE_2_HI_FEES_SVG },
    { file: 'sample-3-mr-prepay.svg', svg: SAMPLE_3_MR_PREPAY_SVG },
    { file: 'sample-4-en-fair.svg', svg: SAMPLE_4_EN_FAIR_SVG },
  ];

  for (const sample of samples) {
    fs.writeFileSync(path.join(SAMPLES_DIR, sample.file), sample.svg, 'utf8');
  }

  console.log(
    `[generate-samples-and-icons] Generated ${icons.length} PNG icons in public/icons/ and ${samples.length} synthetic 800x1000 offer SVGs in public/samples/.`
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  generateAllAssets();
}
