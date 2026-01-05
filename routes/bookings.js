const express = require('express');
const router = express.Router();
const BookingRequest = require('../models/BookingRequest');
const Listing = require('../models/Listing');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Create a booking request
router.post('/', protect, async (req, res) => {
  try {
    const { listingId, message } = req.body;
    const userId = req.userId;

    if (!listingId) {
      return res.status(400).json({ message: 'Listing ID is required' });
    }

    // Get user to check role
    const user = await (require('../models/User')).findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent landlords and admins from booking
    if (user.role !== 'user') {
      return res.status(403).json({ message: 'Only tenants can book properties' });
    }

    // Get listing to find landlord
    const listing = await Listing.findById(listingId);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }

    // Prevent landlord from booking their own listing
    if (listing.landlordId.toString() === userId) {
      return res.status(403).json({ message: 'You cannot book your own listing' });
    }

    // Check if user already has a pending/approved request for this listing
    const existingRequest = await BookingRequest.findOne({
      userId,
      listingId,
      status: { $in: ['pending', 'approved'] }
    });

    if (existingRequest) {
      return res.status(400).json({ message: 'You already have a booking request for this listing' });
    }

    const bookingRequest = new BookingRequest({
      userId,
      listingId,
      landlordId: listing.landlordId,
      message
    });

    await bookingRequest.save();
    await bookingRequest.populate([
      { path: 'userId', select: 'name email' },
      { path: 'listingId', select: 'title' }
    ]);

    // Create notification for landlord
    try {
      const tenant = await (require('../models/User')).findById(userId);
      await Notification.create({
        userId: listing.landlordId,
        type: 'booking_request',
        title: 'New Booking Request',
        message: `${tenant.name || 'A user'} has requested to book your "${listing.title}" listing`,
        relatedId: bookingRequest._id,
        read: false
      });
    } catch (notifError) {
      console.log('Notification creation error (non-critical):', notifError.message);
    }

    res.status(201).json(bookingRequest);
  } catch (error) {
    console.error('Booking request error:', error);
    res.status(500).json({ message: error.message });
  }
});

// Get booking requests for current user (as a tenant)
router.get('/my-requests', protect, async (req, res) => {
  try {
    const requests = await BookingRequest.find({ userId: req.userId })
      .populate('listingId', 'title')
      .sort({ createdAt: -1 });

    res.json(requests);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get booking requests for current user's listings (as a landlord)
router.get('/my-listings-requests', protect, async (req, res) => {
  try {
    const requests = await BookingRequest.find({ landlordId: req.userId })
      .populate('userId', 'name email')
      .populate('listingId', 'title')
      .sort({ createdAt: -1 });

    res.json(requests);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Approve a booking request (by landlord)
router.put('/:requestId/approve', protect, async (req, res) => {
  try {
    const request = await BookingRequest.findById(req.params.requestId);

    if (!request) {
      return res.status(404).json({ message: 'Booking request not found' });
    }

    if (request.landlordId.toString() !== req.userId) {
      return res.status(403).json({ message: 'Not authorized to approve this request' });
    }

    // Mark the listing as booked BEFORE changing status
    const listing = await Listing.findById(request.listingId);
    if (listing) {
      listing.booked = true;
      listing.bookedBy = request.userId._id;
      await listing.save();
    }

    request.status = 'approved';
    request.approvedAt = Date.now();
    await request.save();

    // Populate for response
    await request.populate([
      { path: 'userId', select: 'name email' },
      { path: 'listingId', select: 'title' }
    ]);

    // Create notification for admin
    try {
      const admin = await (require('../models/User')).findOne({ role: 'admin' });
      if (admin) {
        await Notification.create({
          userId: admin._id,
          type: 'booking_approved',
          title: 'Booking Approved',
          message: `${request.userId.name || 'A tenant'} has been approved for "${request.listingId.title}" by the landlord`,
          relatedId: request._id,
          read: false
        });
      }
    } catch (notifError) {
      console.log('Admin notification creation error (non-critical):', notifError.message);
    }

    // Also notify the tenant that their booking was approved
    try {
      await Notification.create({
        userId: request.userId._id,
        type: 'booking_approved',
        title: 'Booking Approved',
        message: `Your booking request for "${request.listingId.title}" has been approved!`,
        relatedId: request._id,
        read: false
      });
    } catch (tenantNotifError) {
      console.log('Tenant notification creation error (non-critical):', tenantNotifError.message);
    }

    res.json({ message: 'Booking request approved', request });
  } catch (error) {
    console.error('Approve error:', error);
    res.status(500).json({ message: error.message });
  }
});

// Reject a booking request (by landlord)
router.put('/:requestId/reject', protect, async (req, res) => {
  try {
    const request = await BookingRequest.findById(req.params.requestId)
      .populate('userId', 'name email')
      .populate('listingId', 'title');

    if (!request) {
      return res.status(404).json({ message: 'Booking request not found' });
    }

    if (request.landlordId.toString() !== req.userId) {
      return res.status(403).json({ message: 'Not authorized to reject this request' });
    }

    const wasApproved = request.status === 'approved';
    
    request.status = 'rejected';
    request.rejectedAt = Date.now();
    await request.save();

    // If it was approved, free up the listing for other bookings
    if (wasApproved) {
      const listing = await Listing.findById(request.listingId);
      if (listing) {
        listing.booked = false;
        listing.bookedBy = null;
        await listing.save();
      }
    }

    // Notify the tenant that their booking was rejected
    try {
      await Notification.create({
        userId: request.userId._id,
        type: 'booking_rejected',
        title: 'Booking Rejected',
        message: `Your booking request for "${request.listingId.title}" has been rejected by the landlord`,
        relatedId: request._id,
        read: false
      });
    } catch (notifError) {
      console.log('Rejection notification error (non-critical):', notifError.message);
    }

    res.json({ message: 'Booking request rejected', request });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Check booking status for a listing
router.get('/check/:listingId', protect, async (req, res) => {
  try {
    const request = await BookingRequest.findOne({
      userId: req.userId,
      listingId: req.params.listingId,
      status: { $in: ['pending', 'approved'] }
    });

    res.json({
      hasRequest: !!request,
      status: request ? request.status : null
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
