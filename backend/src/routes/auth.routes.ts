import { Router } from 'express';
import {
  changePassword,
  getMe,
  login,
  logout,
  register,
  updateMe,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { authLimiter } from '../middleware/rateLimit.middleware';
import { validateBody } from '../middleware/validate.middleware';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateMeSchema,
} from '../schemas/auth.schema';

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), register);
router.post('/login', authLimiter, validateBody(loginSchema), login);
router.post('/logout', logout);

router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, validateBody(updateMeSchema), updateMe);
router.post('/change-password', requireAuth, validateBody(changePasswordSchema), changePassword);

export default router;
