const express = require('express');
const router = express.Router();
const InstituteSettings = require('../models/InstituteSettings');
const { protect, authorize } = require('../middleware/auth');

router.get('/institute-profile', protect, async (req, res) => {
  try {
    const settings = await InstituteSettings.findOne()
      .select('schoolName shortName address phone email website affiliation udise logoUrl principalName directorName')
      .lean();
    const profile = settings || new InstituteSettings().toObject();
    res.status(200).json({ success: true, data: { ...profile, logo: profile.logoUrl || '/schoollogo.png' } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/working-days', protect, async (req, res) => {
  try {
    let settings = await InstituteSettings.findOne();
    if (!settings) {
      settings = await InstituteSettings.create({});
    }
    res.status(200).json({ success: true, data: settings.workingDays });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/working-days', protect, authorize('admin'), async (req, res) => {
  try {
    const { workingDays } = req.body;
    let settings = await InstituteSettings.findOne();
    if (!settings) {
      settings = new InstituteSettings();
    }
    settings.workingDays = workingDays;
    await settings.save();
    res.status(200).json({ success: true, data: settings.workingDays });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/fee-due-date', protect, async (req, res) => {
  try {
    let settings = await InstituteSettings.findOne();
    if (!settings) {
      settings = await InstituteSettings.create({});
    }
    res.status(200).json({ success: true, data: settings.monthlyFeeDueDate || 10 });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/fee-due-date', protect, authorize('admin'), async (req, res) => {
  try {
    const { dueDate } = req.body;
    const dueDay = parseInt(dueDate);
    if (isNaN(dueDay) || dueDay < 1 || dueDay > 28) {
      return res.status(400).json({ success: false, message: 'Invalid due date (must be between 1 and 28)' });
    }
    let settings = await InstituteSettings.findOne();
    if (!settings) {
      settings = new InstituteSettings();
    }
    settings.monthlyFeeDueDate = dueDay;
    await settings.save();
    res.status(200).json({ success: true, data: settings.monthlyFeeDueDate });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
