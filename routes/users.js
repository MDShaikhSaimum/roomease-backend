const express = require('express');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const bcryptjs = require('bcryptjs');

const router = express.Router();

// @route   GET /api/users/profile
// @desc    Get user profile
// @access  Private
router.get('/profile', protect, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json({ success: true, user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT /api/users/profile
// @desc    Update user profile
// @access  Private
router.put(
  '/profile',
  protect,
  [
    body('name', 'Name must be provided').optional().isString(),
    body('email', 'Email must be valid').optional().isEmail(),
    body('gender', 'Invalid gender').optional().isIn(['Male', 'Female', 'Other', '']),
    body('profession', 'Profession must be a string').optional().isString(),
    body('budget', 'Budget must be a number').optional().isNumeric(),
    body('habits', 'Habits must be a string').optional().isString(),
    body('preferredLocation', 'Preferred location must be a string').optional().isString()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, email, gender, profession, budget, habits, preferredLocation } = req.body;

    try {
      let user = await User.findById(req.userId);

      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // Check if new email already exists (if email is being changed)
      if (email && email !== user.email) {
        const existingUser = await User.findOne({ email });
        if (existingUser) {
          return res.status(400).json({ message: 'Email already in use' });
        }
        user.email = email;
      }

      if (name !== undefined) user.name = name;
      if (gender !== undefined) user.gender = gender;
      if (profession !== undefined) user.profession = profession;
      if (budget !== undefined) user.budget = budget;
      if (habits !== undefined) user.habits = habits;
      if (preferredLocation !== undefined) user.preferredLocation = preferredLocation;

      user.updatedAt = Date.now();

      await user.save();

      res.status(200).json({
        success: true,
        message: 'Profile updated successfully',
        user: {
          id: user._id,
          email: user.email,
          name: user.name,
          gender: user.gender,
          profession: user.profession,
          budget: user.budget,
          habits: user.habits,
          preferredLocation: user.preferredLocation
        }
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// @route   PUT /api/users/reset-password
// @desc    Reset user password
// @access  Private
router.put(
  '/reset-password',
  protect,
  [
    body('oldPassword', 'Old password is required').exists(),
    body('newPassword', 'New password must be at least 6 characters').isLength({ min: 6 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { oldPassword, newPassword } = req.body;

    try {
      const user = await User.findById(req.userId);

      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // Check if old password is correct
      const isMatch = await user.matchPassword(oldPassword);
      if (!isMatch) {
        return res.status(400).json({ message: 'Old password is incorrect' });
      }

      // Update password
      user.password = newPassword;
      user.updatedAt = Date.now();

      await user.save();

      res.status(200).json({
        success: true,
        message: 'Password updated successfully'
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

module.exports = router;
