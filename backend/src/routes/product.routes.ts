import { Router } from 'express';
import {
  createProduct,
  deleteProduct,
  deleteProductTranslation,
  getCategories,
  getProductById,
  listProducts,
  updateProduct,
  uploadProductImage,
  upsertProductTranslation,
} from '../controllers/product.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { uploadSingleImage } from '../middleware/upload.middleware';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware';
import {
  createProductSchema,
  listProductsQuerySchema,
  productIdParamSchema,
  translationLangParamSchema,
  updateProductSchema,
  upsertTranslationSchema,
} from '../schemas/product.schema';

const router = Router();

router.use(requireAuth);

// Static routes before parameterized /:id routes
router.get('/categories', getCategories);
router.post('/upload-image', uploadSingleImage, uploadProductImage);

router.get('/', validateQuery(listProductsQuerySchema), listProducts);
router.get('/:id', validateParams(productIdParamSchema), getProductById);
router.post('/', validateBody(createProductSchema), createProduct);
router.patch(
  '/:id',
  validateParams(productIdParamSchema),
  validateBody(updateProductSchema),
  updateProduct,
);
router.delete('/:id', validateParams(productIdParamSchema), deleteProduct);

router.post(
  '/:id/translations',
  validateParams(productIdParamSchema),
  validateBody(upsertTranslationSchema),
  upsertProductTranslation,
);
router.delete(
  '/:id/translations/:lang',
  validateParams(translationLangParamSchema),
  deleteProductTranslation,
);

export default router;
