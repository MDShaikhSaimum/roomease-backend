const express = require('express');
const { body, validationResult } = require('express-validator');
const Listing = require('../models/Listing');
const User = require('../models/User');
const Report = require('../models/Report');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

// Middleware to check if user is admin
const isAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized as admin' });
    }
    next();
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

// @route   GET /api/admin/listings
// @desc    Get all pending listings for admin approval
// @access  Private (Admin only)
router.get('/listings', protect, isAdmin, async (req, res) => {
  try {
    const status = req.query.status || 'pending'; // pending, approved, rejected
    const listings = await Listing.find({ status })
      .populate('landlordId', 'name email')
      .populate('approvedBy', 'name email')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: listings.length,
      listings
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/admin/listings/:id
// @desc    Get a single listing for review
// @access  Private (Admin only)
router.get('/listings/:id', protect, isAdmin, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id)
      .populate('landlordId', 'name email')
      .populate('approvedBy', 'name email');

    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }

    res.status(200).json({
      success: true,
      listing
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT /api/admin/listings/:id/approve
// @desc    Approve a listing
// @access  Private (Admin only)
router.put(
  '/listings/:id/approve',
  protect,
  isAdmin,
  async (req, res) => {
    try {
      const listing = await Listing.findById(req.params.id);

      if (!listing) {
        return res.status(404).json({ message: 'Listing not found' });
      }

      if (listing.status !== 'pending') {
        return res.status(400).json({ message: 'Only pending listings can be approved' });
      }

      listing.status = 'approved';
      listing.approvedBy = req.userId;
      listing.rejectionReason = '';
      listing.updatedAt = Date.now();

      await listing.save();

      // Create notification for landlord
      const notification = new Notification({
        userId: listing.landlordId,
        type: 'listing_approved',
        title: 'Listing Approved',
        message: `Your listing "${listing.title}" has been approved and is now visible to users.`,
        relatedId: listing._id,
        relatedModel: 'Listing'
      });
      await notification.save();

      res.status(200).json({
        success: true,
        message: 'Listing approved successfully',
        listing
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// @route   PUT /api/admin/listings/:id/reject
// @desc    Reject a listing with reason
// @access  Private (Admin only)
router.put(
  '/listings/:id/reject',
  protect,
  isAdmin,
  [
    body('reason', 'Rejection reason is required').trim().notEmpty()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const listing = await Listing.findById(req.params.id);

      if (!listing) {
        return res.status(404).json({ message: 'Listing not found' });
      }

      if (listing.status !== 'pending') {
        return res.status(400).json({ message: 'Only pending listings can be rejected' });
      }

      listing.status = 'rejected';
      listing.rejectionReason = req.body.reason;
      listing.updatedAt = Date.now();

      await listing.save();

      // Create notification for landlord
      const notification = new Notification({
        userId: listing.landlordId,
        type: 'listing_rejected',
        title: 'Listing Rejected',
        message: `Your listing "${listing.title}" was rejected. Reason: ${req.body.reason}`,
        relatedId: listing._id,
        relatedModel: 'Listing'
      });
      await notification.save();

      res.status(200).json({
        success: true,
        message: 'Listing rejected',
        listing
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// @route   GET /api/admin/stats
// @desc    Get admin dashboard stats
// @access  Private (Admin only)
router.get('/stats', protect, isAdmin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalListings = await Listing.countDocuments();
    const pendingListings = await Listing.countDocuments({ status: 'pending' });
    const approvedListings = await Listing.countDocuments({ status: 'approved' });
    const rejectedListings = await Listing.countDocuments({ status: 'rejected' });
    const totalReports = await Report.countDocuments();
    const pendingReports = await Report.countDocuments({ status: 'pending' });
    const resolvedReports = await Report.countDocuments({ status: 'resolved' });

    res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        totalListings,
        pendingListings,
        approvedListings,
        rejectedListings,
        totalReports,
        pendingReports,
        resolvedReports
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/admin/reports
// @desc    Get all reports for admin review
// @access  Private (Admin only)
router.get('/reports', protect, isAdmin, async (req, res) => {
  try {
    const status = req.query.status || 'pending'; // pending, investigating, resolved, dismissed
    const reports = await Report.find({ status })
      .populate('reportedBy', 'name email')
      .populate('listingId', 'title')
      .populate('reportedUserId', 'email name')
      .populate('resolvedBy', 'name email')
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

// @route   GET /api/admin/reports/:id
// @desc    Get a specific report
// @access  Private (Admin only)
router.get('/reports/:id', protect, isAdmin, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id)
      .populate('reportedBy', 'name email')
      .populate('listingId', 'title')
      .populate('reportedUserId', 'email name')
      .populate('resolvedBy', 'name email');

    if (!report) {
      return res.status(404).json({ message: 'Report not found' });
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

// @route   PUT /api/admin/reports/:id/update
// @desc    Update report status and resolution
// @access  Private (Admin only)
router.put(
  '/reports/:id/update',
  protect,
  isAdmin,
  [
    body('status', 'Status is required').isIn(['pending', 'investigating', 'resolved', 'dismissed']),
    body('resolution', 'Resolution details are required').optional().trim()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      let report = await Report.findById(req.params.id);

      if (!report) {
        return res.status(404).json({ message: 'Report not found' });
      }

      report.status = req.body.status;
      if (req.body.resolution) {
        report.resolution = req.body.resolution;
      }
      if (req.body.status === 'resolved' || req.body.status === 'dismissed') {
        report.resolvedBy = req.userId;
      }
      report.updatedAt = Date.now();

      await report.save();

      res.status(200).json({
        success: true,
        message: 'Report updated successfully',
        report
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

module.exports = router;
