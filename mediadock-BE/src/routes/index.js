import { Router } from 'express';
import { health } from '../controllers/health.controller.js';
import { notFound } from '../middleware/errorHandler.js';
import mediaRoutes from './media.routes.js';

const router = Router();

router.get('/health', health);
router.use('/', mediaRoutes);
// Future modules plug in here, e.g. router.use('/history', historyRoutes);

router.use(notFound);

export default router;
