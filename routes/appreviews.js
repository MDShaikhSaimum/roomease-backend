const express = require('express');
const router = express.Router();
const AppReview = require('../models/AppReview');
const { protect } = require('../middleware/auth');

// Create an app review
router.post('/', protect, async (req, res) => {
  try {
    const { rating, title, comment } = req.body;
    const userId = req.userId;

    if (!rating || !title || !comment) {
      return res.status(400).json({ message: 'Rating, title, and comment are required' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    // Check if user already reviewed the app
    const existingReview = await AppReview.findOne({ userId });
    if (existingReview) {
      // Update existing review
      existingReview.rating = rating;
      existingReview.title = title;
      existingReview.comment = comment;
      existingReview.updatedAt = Date.now();
      await existingReview.save();
      
      await existingReview.populate('userId', 'name email');
      return res.json({ message: 'Review updated successfully', review: existingReview });
    }

    const review = new AppReview({
      userId,
      rating,
      title,
      comment
    });

    await review.save();
    await review.populate('userId', 'name email');

    res.status(201).json(review);
  } catch (error) {
    console.error('App review error:', error);
    res.status(500).json({ message: error.message });
  }
});

// Get all app reviews
router.get('/', async (req, res) => {
  try {
    const reviews = await AppReview.find()
      .populate('userId', 'name email')
      .sort({ createdAt: -1 });

    // Calculate average rating
    const avgRating = reviews.length > 0 
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : 0;

    res.json({
      reviews,
      totalReviews: reviews.length,
      averageRating: avgRating
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get user's review
router.get('/my-review', protect, async (req, res) => {
  try {
    const review = await AppReview.findOne({ userId: req.userId })
      .populate('userId', 'name email');

    if (!review) {
      return res.json({ review: null });
    }

    res.json({ review });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete user's review
router.delete('/my-review', protect, async (req, res) => {
  try {
    const review = await AppReview.findOneAndDelete({ userId: req.userId });

    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    res.json({ message: 'Review deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Mark review as helpful
router.post('/:reviewId/helpful', async (req, res) => {
  try {
    const review = await AppReview.findByIdAndUpdate(
      req.params.reviewId,
      { $inc: { helpful: 1 } },
      { new: true }
    );

    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    res.json(review);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Mark review as not helpful
router.post('/:reviewId/not-helpful', async (req, res) => {
  try {
    const review = await AppReview.findByIdAndUpdate(
      req.params.reviewId,
      { $inc: { notHelpful: 1 } },
      { new: true }
    );

    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    res.json(review);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
