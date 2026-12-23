import { Router } from 'express';
import authRoutes from './auth.routes';
import healthRoutes from './health.routes';
import integrationRoutes from './integration.routes';
import productRoutes from './product.routes';
import userRoutes from './user.routes';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/products', productRoutes);
router.use('/integrations', integrationRoutes);

export default router;
