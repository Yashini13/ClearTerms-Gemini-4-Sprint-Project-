import { Router } from 'express';
import { serverConfig } from '../config';

export const healthRouter = Router();

healthRouter.get('/healthz', (_req, res) => {
  res.status(200).json({
    ok: true,
    demoModeDefault: serverConfig.defaultDemoMode,
    hasGeminiKey: serverConfig.hasGeminiKey,
    hasFirebaseConfig: serverConfig.hasFirebaseWebConfig,
    region: serverConfig.region,
    timestamp: Date.now(),
  });
});

healthRouter.get('/firebase-config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.status(200).json({
    enabled: serverConfig.hasFirebaseWebConfig,
    config: serverConfig.firebaseWebConfig,
  });
});
