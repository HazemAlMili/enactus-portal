// server/src/routes/userRoutes.ts
import express from 'express';
import { getLeaderboard, getUsers, createUser, deleteUser, updateAvatar, addWarning, deleteWarning, getWarningsInsights, getMemberHistory } from '../controllers/userController';
import { protect, authorize, authorizeHROnly } from '../middleware/authMiddleware';
import { createUserSchema, validationMiddleware } from '../lib/validation';

const router = express.Router();

// Avatar Routes
router.put('/avatar', protect, updateAvatar);
router.delete('/avatar', protect, updateAvatar);

// Leaderboard
router.get('/leaderboard', protect, getLeaderboard);

// Warnings Insights (HR/Admin/Heads)
router.get('/warnings-insights', protect, authorize('HR', 'General President', 'Vice President', 'Head', 'Vice Head', 'super_admin'), getWarningsInsights);

// User Management (Squad)
router.route('/')
  .get(protect, getUsers)
  .post(protect, authorizeHROnly, validationMiddleware(createUserSchema), createUser);

// Warning Actions (Only HR / Super Admin)
router.post('/:id/warning', protect, authorizeHROnly, addWarning);
router.delete('/:id/warning/:index', protect, authorizeHROnly, deleteWarning);

// Member History
router.get('/:id/history', protect, authorize('HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head', 'super_admin'), getMemberHistory);

// Delete User (Only HR / Super Admin via authorizeHROnly)
router.route('/:id')
  .delete(protect, authorizeHROnly, deleteUser);

export default router;
