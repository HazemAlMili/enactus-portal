// Import Express
import express from 'express';
// Import Controllers
import { getLeaderboard, getUsers, createUser, deleteUser, updateAvatar, addWarning, deleteWarning, getWarningsInsights, getMemberHistory } from '../controllers/userController';
// Import Auth Middleware
import { protect, authorize, authorizeHROnly } from '../middleware/authMiddleware';

// Import Validation
import { createUserSchema } from '../lib/validation';
import { validationMiddleware } from '../lib/validation';

// Initialize Router
const router = express.Router();

// Avatar Routes
router.put('/avatar', protect, updateAvatar);
router.delete('/avatar', protect, updateAvatar); // Reuse updateAvatar with null payload

// Public/Private Leaderboard Route
router.get('/leaderboard', protect, getLeaderboard); // Fetch Top Users

// Warnings Insights Route (HR/Admin)
router.get('/warnings-insights', protect, authorize('HR', 'General President', 'Vice President'), getWarningsInsights);

// Route: /api/users (User Management)
router.route('/')
  .get(protect, authorize('HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head', 'Member'), getUsers)
  .post(protect, authorizeHROnly, validationMiddleware(createUserSchema), createUser); // ONLY HR DEPARTMENT can recruit

// Route: /api/users/:id/warning - ONLY HR DEPARTMENT
router.post('/:id/warning', protect, authorizeHROnly, addWarning);
router.delete('/:id/warning/:index', protect, authorizeHROnly, deleteWarning);

// Route: /api/users/:id/history (Comprehensive view for HR/Head/Vice/Admin)
router.get('/:id/history', protect, authorize('HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head'), getMemberHistory);

// Route: /api/users/:id (Delete User) - ONLY HR DEPARTMENT
router.route('/:id')
  .delete(protect, authorizeHROnly, deleteUser);

// Export Router
export default router;
