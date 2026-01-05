const express = require('express');
const { body, validationResult } = require('express-validator');
const Report = require('../models/Report');
const User = require('../models/User');
const { protect } = require('../middleware/auth');

const router = express.Router();

// @route   POST /api/reports
// @desc    Submit a report or complaint
// @access  Private
router.post(
  '/',
  protect,
  [
    body('reportType', 'Report type is required').isIn(['scam', 'fake_listing', 'inappropriate_behavior', 'other']),
    body('description', 'Description is required').trim().notEmpty()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { reportType, description, listingId, reportedUserId } = req.body;

      // Ensure either listingId or reportedUserId is provided
      if (!listingId && !reportedUserId) {
        return res.status(400).json({ message: 'Either listingId or reportedUserId must be provided' });
      }

      const report = new Report({
        reportedBy: req.userId,
        reportType,
        description,
        listingId: listingId || null,
        reportedUserId: reportedUserId || null
      });

      await report.save();

      res.status(201).json({
        success: true,
        message: 'Report submitted successfully. Our team will review it shortly.',
        report
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// @route   GET /api/reports/my-reports
// @desc    Get reports submitted by logged-in user
// @access  Private
router.get('/my-reports', protect, async (req, res) => {
  try {
    const reports = await Report.find({ reportedBy: req.userId })
      .populate('listingId', 'title')
      .populate('reportedUserId', 'email name')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: reports.length,
      reports
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/reports/:id
// @desc    Get a specific report
// @access  Private
router.get('/:id', protect, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id)
      .populate('reportedBy', 'email name')
      .populate('listingId', 'title')
      .populate('reportedUserId', 'email name')
      .populate('resolvedBy', 'email name');

    if (!report) {
      return res.status(404).json({ message: 'Report not found' });
    }

    // Check if user can view this report (only reporter or admin)
    const user = await User.findById(req.userId);
    if (report.reportedBy.toString() !== req.userId && user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to view this report' });
    }

    res.status(200).json({
      success: true,
      report
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
