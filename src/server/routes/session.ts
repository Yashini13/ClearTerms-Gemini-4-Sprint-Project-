import { Router } from 'express';
import { meteredRateLimiter } from '../security/rateLimiter';
import { issueWsTicket } from '../security/sessionTicket';

export const sessionRouter = Router();

sessionRouter.post('/session', meteredRateLimiter, (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const origin =
    typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const issued = issueWsTicket({ clientIp, origin });
  res.status(200).json(issued);
});
