import { Router } from 'express';
import { getDeliveryStats } from '../services/steadfastService.js';

const router = Router();

/**
 * GET /api/steadfast/fraud-check/:phone
 *
 * Returns delivery statistics (success / cancel / total / success_ratio)
 * for the given Bangladeshi mobile number.
 */
router.get('/fraud-check/:phone', async (req, res) => {
  const result = await getDeliveryStats(req.params.phone);

  // Service returned an error payload
  if (result.error) {
    const isInvalidPhone = (result.message ?? '').startsWith('Invalid Bangladeshi mobile number');
    const status = isInvalidPhone ? 400 : 502;

    return res.status(status).json({
      provider: 'steadfast',
      phone: req.params.phone,
      ...result,
    });
  }

  return res.json({
    provider: 'steadfast',
    phone: req.params.phone,
    ...result,
  });
});

export default router;
