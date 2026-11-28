// Import Express
import express from 'express';
// Import Controllers
import { submitHours, getHours, updateHourStatus, deleteHourLog, recalculateUserHours, rejectHoursObserverMiddleware } from '../controllers/hourController';
// Import Auth Middleware
import { protect, authorize } from '../middleware/authMiddleware';

// Import Validation
import { createHourLogSchema, validationMiddleware } from '../lib/validation';

// Initialize Router
const router = express.Router();

// Route: /api/hours
router.route('/')
  .post(protect, rejectHoursObserverMiddleware, validationMiddleware(createHourLogSchema), submitHours) // Submit new hours (Authenticated non-observer users)
  .get(protect, getHours); // Get history (Authenticated users)

// Route: /api/hours/:id
router.route('/:id')
  .put(protect, rejectHoursObserverMiddleware, authorize('HR', 'Head', 'Vice Head', 'Member', 'super_admin'), updateHourStatus) // Approve/Reject hours
  .delete(protect, rejectHoursObserverMiddleware, authorize('HR', 'Head', 'Vice Head', 'super_admin'), deleteHourLog); // Delete log

// Route: /api/hours/recalculate
router.route('/recalculate/sync')
  .post(protect, rejectHoursObserverMiddleware, authorize('HR', 'Head', 'Vice Head', 'super_admin'), recalculateUserHours); // Recalculate totals

// Export Router
export default router;
