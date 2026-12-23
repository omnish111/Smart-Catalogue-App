import { Router } from 'express';
import {
  handleEnhanceImage,
  handleGenerateDescription,
  handleTranslate,
} from '../controllers/integration.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { integrationLimiter } from '../middleware/rateLimit.middleware';
import { maybeUploadSingleImage } from '../middleware/upload.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { generateDescriptionSchema, translateSchema } from '../schemas/integration.schema';

const router = Router();

router.use(requireAuth, integrationLimiter);

router.post('/enhance-image', maybeUploadSingleImage, handleEnhanceImage);
router.post(
  '/generate-description',
  validateBody(generateDescriptionSchema),
  handleGenerateDescription,
);
router.post('/translate', validateBody(translateSchema), handleTranslate);

export default router;
