/**
 * Teacher Portal API routes.
 * All routes require authentication; management endpoints are admin-only.
 */
const express = require('express');
const router = express.Router();
const {
  getAllTeachers,
  getTeacherById,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  getTeacherDashboardStats,
  getMyClass,
  getMyProfile,
} = require('../controllers/teacherController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/me', authorize('teacher'), getMyProfile);
router.get('/dashboard/stats', authorize('teacher'), getTeacherDashboardStats);
router.get('/my-class', authorize('teacher'), getMyClass);

router.route('/')
  .get(authorize('admin'), getAllTeachers)
  .post(authorize('admin'), createTeacher);

router.route('/:id')
  .get(authorize('admin'), getTeacherById)
  .put(authorize('admin'), updateTeacher)
  .delete(authorize('admin'), deleteTeacher);

module.exports = router;