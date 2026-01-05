const express = require('express');
const router = express.Router();
const Wishlist = require('../models/Wishlist');
const { protect } = require('../middleware/auth');

// Check if listing is in wishlist (must come before generic GET)
router.get('/check/:listingId', protect, async (req, res) => {
  try {
    const wishlist = await Wishlist.findOne({
      userId: req.userId,
      listingId: req.params.listingId
    });

    res.json({ inWishlist: !!wishlist });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get user's wishlist
router.get('/', protect, async (req, res) => {
  try {
    const wishlist = await Wishlist.find({ userId: req.userId })
      .populate({
        path: 'listingId',
        select: 'title description rent address city state zipCode bedrooms bathrooms amenities images status'
      })
      .sort({ createdAt: -1 });

    res.json(wishlist);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Add to wishlist
router.post('/', protect, async (req, res) => {
  try {
    const { listingId } = req.body;
    const userId = req.userId;

    console.log('POST /api/wishlist called');
    console.log('userId:', userId);
    console.log('listingId:', listingId);

    if (!listingId) {
      return res.status(400).json({ message: 'Listing ID is required' });
    }

    // Check if already in wishlist
    const existing = await Wishlist.findOne({ userId, listingId });
    if (existing) {
      console.log('Item already in wishlist');
      return res.status(400).json({ message: 'Listing already in wishlist' });
    }

    const wishlist = new Wishlist({ userId, listingId });
    await wishlist.save();
    console.log('Wishlist item saved:', wishlist);
    
    await wishlist.populate('listingId');
    console.log('Wishlist item populated:', wishlist);

    res.status(201).json(wishlist);
  } catch (error) {
    console.error('Wishlist POST error:', error);
    res.status(500).json({ message: error.message });
  }
});

// Remove from wishlist
router.delete('/:listingId', protect, async (req, res) => {
  try {
    const result = await Wishlist.findOneAndDelete({
      userId: req.userId,
      listingId: req.params.listingId
    });

    if (!result) {
      return res.status(404).json({ message: 'Item not in wishlist' });
    }

    res.json({ message: 'Removed from wishlist' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
