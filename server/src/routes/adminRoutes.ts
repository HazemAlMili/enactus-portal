import express from 'express';
import { protect } from '../middleware/authMiddleware';
import { getSystemStats, cleanupTestData, triggerBackup, fixTaskApprovalLogs } from '../controllers/adminController';

const router = express.Router();

/**
 * Admin Routes - System Monitoring & Management
 * 
 * SECURITY: All routes protected by JWT auth + Admin role check
 * Real-profile super_admin or IT Head only; test profiles cannot use global maintenance.
 */

// Check stored admin role and the real/test boundary before global operations.
const authorizeAdmin = (req: any, res: any, next: any) => {
  const isAdmin = (req.user?.role === 'Head' && req.user?.department === 'IT') || req.user?.role === 'super_admin';
  
  if (!isAdmin || req.user?.is_test === true) {
    return res.status(403).json({ 
      message: 'Access denied. This endpoint is restricted to administrators only.' 
    });
  }
  next();
};

// GET /api/admin/stats - Get comprehensive system statistics
router.get('/stats', protect, authorizeAdmin, getSystemStats);

// POST /api/admin/cleanup-test-data - Delete all test data
router.post('/cleanup-test-data', protect, authorizeAdmin, cleanupTestData);

// POST /api/admin/trigger-backup - Manually trigger backup
router.post('/trigger-backup', protect, authorizeAdmin, triggerBackup);

// POST /api/admin/fix-task-approval-logs - One-time data correction (dry-run by default)
router.post('/fix-task-approval-logs', protect, authorizeAdmin, fixTaskApprovalLogs);

export default router;
