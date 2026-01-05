const express = require('express');
const { body, validationResult } = require('express-validator');
const Listing = require('../models/Listing');
const User = require('../models/User');
const { protect } = require('../middleware/auth');

const router = express.Router();

// @route   POST /api/listings
// @desc    Create a new listing
// @access  Private (Landlords only)
router.post(
  '/',
  protect,
  [
    body('title', 'Title is required').trim().notEmpty(),
    body('description', 'Description is required').trim().notEmpty(),
    body('rent', 'Rent must be a valid number').isFloat({ min: 0 }),
    body('address', 'Address is required').trim().notEmpty(),
    body('city', 'City is required').trim().notEmpty(),
    body('state', 'State is required').trim().notEmpty(),
    body('zipCode', 'Zip code is required').trim().notEmpty(),
    body('bedrooms', 'Bedrooms must be a valid number').isInt({ min: 0 }),
    body('bathrooms', 'Bathrooms must be a valid number').isInt({ min: 0 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const user = await User.findById(req.userId);
      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // Check if user is landlord
      if (user.role !== 'landlord') {
        return res.status(403).json({ message: 'Only landlords can create listings' });
      }

      const { title, description, rent, address, city, state, zipCode, bedrooms, bathrooms, amenities, images, latitude, longitude, landlordPhone } = req.body;

      const listing = new Listing({
        landlordId: req.userId,
        landlordPhone: landlordPhone || '',
        title,
        description,
        rent,
        address,
        city,
        state,
        zipCode,
        latitude: latitude || 0,
        longitude: longitude || 0,
        bedrooms,
        bathrooms,
        amenities: amenities || [],
        images: images || []
      });

      await listing.save();

      res.status(201).json({
        success: true,
        message: 'Listing created successfully and is pending admin approval',
        listing
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// @route   GET /api/listings
// @desc    Get all approved listings with filtering and search
// @access  Public
router.get('/', async (req, res) => {
  try {
    const { location, minPrice, maxPrice, bedrooms, bathrooms, search } = req.query;
    
    let filter = { 
      status: 'approved',
      booked: { $ne: true }
    };

    // Search by location (city, state, address)
    if (location) {
      filter.$or = [
        { city: { $regex: location, $options: 'i' } },
        { state: { $regex: location, $options: 'i' } },
        { address: { $regex: location, $options: 'i' } }
      ];
    }

    // Price range filter
    if (minPrice || maxPrice) {
      filter.rent = {};
      if (minPrice) filter.rent.$gte = parseFloat(minPrice);
      if (maxPrice) filter.rent.$lte = parseFloat(maxPrice);
    }

    // Bedrooms filter
    if (bedrooms) {
      filter.bedrooms = { $gte: parseInt(bedrooms) };
    }

    // Bathrooms filter
    if (bathrooms) {
      filter.bathrooms = { $gte: parseInt(bathrooms) };
    }

    // Search in title and description
    if (search) {
      filter.$or = filter.$or ? [...filter.$or, { title: { $regex: search, $options: 'i' } }, { description: { $regex: search, $options: 'i' } }] : [{ title: { $regex: search, $options: 'i' } }, { description: { $regex: search, $options: 'i' } }];
    }

    const listings = await Listing.find(filter)
      .populate('landlordId', 'name email')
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

// @route   GET /api/listings/:id
// @desc    Get a single listing by ID
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id)
      .populate('landlordId', 'name email');

    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }

    if (listing.status !== 'approved') {
      return res.status(403).json({ message: 'This listing is not available' });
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

// @route   GET /api/listings/landlord/my-listings
// @desc    Get all listings created by logged-in landlord
// @access  Private
router.get('/landlord/my-listings', protect, async (req, res) => {
  try {
    const listings = await Listing.find({ landlordId: req.userId })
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

// @route   PUT /api/listings/:id
// @desc    Update a listing (only by landlord who created it)
// @access  Private
router.put(
  '/:id',
  protect,
  [
    body('title', 'Title is required').optional().trim().notEmpty(),
    body('description', 'Description is required').optional().trim().notEmpty(),
    body('rent', 'Rent must be a valid number').optional().isFloat({ min: 0 }),
    body('address', 'Address is required').optional().trim().notEmpty(),
    body('city', 'City is required').optional().trim().notEmpty(),
    body('state', 'State is required').optional().trim().notEmpty(),
    body('zipCode', 'Zip code is required').optional().trim().notEmpty(),
    body('bedrooms', 'Bedrooms must be a valid number').optional().isInt({ min: 0 }),
    body('bathrooms', 'Bathrooms must be a valid number').optional().isInt({ min: 0 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      let listing = await Listing.findById(req.params.id);

      if (!listing) {
        return res.status(404).json({ message: 'Listing not found' });
      }

      // Check if user is the landlord who created the listing
      if (listing.landlordId.toString() !== req.userId) {
        return res.status(403).json({ message: 'Not authorized to update this listing' });
      }

      // Don't allow editing approved listings
      if (listing.status === 'approved') {
        return res.status(400).json({ message: 'Cannot edit an approved listing' });
      }

      // Update fields
      const { title, description, rent, address, city, state, zipCode, bedrooms, bathrooms, amenities, images, latitude, longitude, landlordPhone } = req.body;
      
      if (title) listing.title = title;
      if (description) listing.description = description;
      if (rent !== undefined) listing.rent = rent;
      if (address) listing.address = address;
      if (city) listing.city = city;
      if (state) listing.state = state;
      if (zipCode) listing.zipCode = zipCode;
      if (bedrooms !== undefined) listing.bedrooms = bedrooms;
      if (bathrooms !== undefined) listing.bathrooms = bathrooms;
      if (latitude !== undefined) listing.latitude = latitude;
      if (longitude !== undefined) listing.longitude = longitude;
      if (landlordPhone) listing.landlordPhone = landlordPhone;
      if (amenities) listing.amenities = amenities;
      if (images) listing.images = images;

      listing.updatedAt = Date.now();
      await listing.save();

      res.status(200).json({
        success: true,
        message: 'Listing updated successfully',
        listing
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// @route   DELETE /api/listings/:id
// @desc    Delete a listing (only by landlord who created it)
// @access  Private
router.delete('/:id', protect, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);

    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }

    // Check if user is the landlord who created the listing
    if (listing.landlordId.toString() !== req.userId) {
      return res.status(403).json({ message: 'Not authorized to delete this listing' });
    }

    await Listing.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Listing deleted successfully'
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
