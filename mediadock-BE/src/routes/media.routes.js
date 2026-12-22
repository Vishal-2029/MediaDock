import { Router } from 'express';
import * as media from '../controllers/media.controller.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validateUrl } from '../middleware/validateUrl.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.post('/preview', rateLimit, validateUrl, asyncHandler(media.preview));
router.get('/stream', validateUrl, asyncHandler(media.stream));
router.post('/download', rateLimit, validateUrl, asyncHandler(media.download));
router.get('/download/:jobId', media.downloadStatus);
router.get('/file/:token', asyncHandler(media.file));
router.get('/item', validateUrl, asyncHandler(media.item));
router.get('/thumbnail', validateUrl, asyncHandler(media.thumbnail));

export default router;
