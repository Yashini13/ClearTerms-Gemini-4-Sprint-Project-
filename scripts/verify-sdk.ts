import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { serverConfig } from '../src/server/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseSemver(version: string): [number, number, number] {
  const clean = version.replace(/^[^0-9]*/, '');
  const [maj = '0', min = '0', pat = '0'] = clean.split('.');
  return [Number(maj) || 0, Number(min) || 0, Number(pat) || 0];
}

async function verifySdk() {
  const pkgJsonPath = path.resolve(
    __dirname,
    '../node_modules/@google/genai/package.json'
  );
  if (!fs.existsSync(pkgJsonPath)) {
    throw new Error('@google/genai is not installed in node_modules');
  }

  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')) as {
    version: string;
  };
  const [major, minor] = parseSemver(pkg.version);
  if (major < 3 || (major === 3 && minor < 2)) {
    throw new Error(
      `@google/genai version ${pkg.version} is older than required >= 3.2.0`
    );
  }

  const probeClient = new GoogleGenAI({
    apiKey: serverConfig.geminiApiKey || 'offline-smoke-check-key',
    apiVersion: serverConfig.models.betaApiVersion,
  }) as unknown as Record<string, unknown>;

  const hasModels = typeof probeClient.models === 'object' && probeClient.models !== null;
  const hasLive = typeof probeClient.live === 'object' && probeClient.live !== null;
  const hasDecisions =
    typeof probeClient.decisions === 'object' && probeClient.decisions !== null;
  const hasInteractions =
    typeof probeClient.interactions === 'object' &&
    probeClient.interactions !== null;

  console.log(
    JSON.stringify(
      {
        ok: true,
        sdkVersion: pkg.version,
        surfaces: {
          models: hasModels,
          live: hasLive,
          decisions: hasDecisions,
          interactions: hasInteractions,
        },
        config: {
          hasGeminiKey: serverConfig.hasGeminiKey,
          demoModeDefault: serverConfig.defaultDemoMode,
          models: serverConfig.models,
          region: serverConfig.region,
        },
      },
      null,
      2
    )
  );

  if (process.argv.includes('--live')) {
    if (!serverConfig.hasGeminiKey) {
      console.warn(
        '[verify-sdk] --live passed, but GEMINI_API_KEY is not yet configured in .env. Skipping live request.'
      );
      return;
    }
    const liveCheckClient = new GoogleGenAI({
      apiKey: serverConfig.geminiApiKey,
    });
    const res = await liveCheckClient.models.generateContent({
      model: serverConfig.models.extraction,
      contents: 'Reply with OK',
    });
    console.log('[verify-sdk] Live model check succeeded:', Boolean(res.text));
  }
}

verifySdk().catch((err) => {
  console.error('[verify-sdk] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
