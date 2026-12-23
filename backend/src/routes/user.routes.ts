import { Router } from 'express';
import {
  createUser,
  deleteUser,
  getUserById,
  listUsers,
  updateUser,
} from '../controllers/user.controller';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
} from '../schemas/user.schema';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/', validateQuery(listUsersQuerySchema), listUsers);
router.get('/:id', validateParams(userIdParamSchema), getUserById);
router.post('/', validateBody(createUserSchema), createUser);
router.patch('/:id', validateParams(userIdParamSchema), validateBody(updateUserSchema), updateUser);
router.delete('/:id', validateParams(userIdParamSchema), deleteUser);

export default router;
