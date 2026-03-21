// server/src/routes/authRoutes.ts
import express from 'express';
import { getMe, changePassword } from '../controllers/authController';
import { protect } from '../middleware/authMiddleware';

const router = express.Router();

router.get('/me', protect, getMe);
router.post('/change-password', protect, changePassword);

export default router;
