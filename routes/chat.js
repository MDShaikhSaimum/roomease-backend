const express = require('express');
const router = express.Router();
const Chat = require('../models/Chat');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');
const mongoose = require('mongoose');

// Start or get existing chat
router.post('/', protect, async (req, res) => {
  try {
    const { otherUserId, listingId } = req.body;
    const userId = req.userId;

    // Validate if users are different
    if (userId === otherUserId) {
      return res.status(400).json({ message: 'Cannot chat with yourself' });
    }

    // Check if chat already exists
    let chat = await Chat.findOne({
      participants: { $all: [userId, otherUserId] }
    });

    if (!chat) {
      chat = new Chat({
        participants: [userId, otherUserId],
        listingId: listingId || null
      });
      await chat.save();
    }

    res.json(chat);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get user's chats
router.get('/', protect, async (req, res) => {
  try {
    const userId = req.userId;
    const chats = await Chat.find({ participants: userId })
      .populate('participants', 'name email')
      .populate('listingId', 'title')
      .sort({ lastMessageTime: -1 });

    res.json(chats);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get specific chat with messages
router.get('/:chatId', protect, async (req, res) => {
  try {
    const chat = await Chat.findById(req.params.chatId)
      .populate('participants', 'name email')
      .populate('messages.senderId', 'name email')
      .populate('listingId');

    if (!chat) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    // Check authorization
    if (!chat.participants.some(p => p._id.toString() === req.userId)) {
      return res.status(403).json({ message: 'Not authorized to view this chat' });
    }

    // Mark messages as read
    chat.messages.forEach(msg => {
      if (msg.senderId._id.toString() !== req.userId) {
        msg.read = true;
      }
    });
    await chat.save();

    res.json(chat);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Send message
router.post('/:chatId/messages', protect, async (req, res) => {
  try {
    const { content } = req.body;
    const chatId = req.params.chatId;
    const userId = req.userId;

    if (!content || content.trim() === '') {
      return res.status(400).json({ message: 'Message cannot be empty' });
    }

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    // Check authorization
    if (!chat.participants.some(p => p.toString() === userId)) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const message = {
      senderId: new mongoose.Types.ObjectId(userId),
      content,
      timestamp: new Date(),
      read: false
    };

    chat.messages.push(message);
    chat.lastMessage = content;
    chat.lastMessageTime = new Date();
    await chat.save();

    // Notify other participant
    const otherUserId = chat.participants.find(p => p.toString() !== userId);
    const notification = new Notification({
      userId: otherUserId,
      type: 'message',
      title: 'New Message',
      message: `You have a new message: "${content.substring(0, 50)}..."`,
      relatedId: chatId,
      relatedModel: 'Chat'
    });
    await notification.save();

    res.json(chat);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete chat
router.delete('/:chatId', protect, async (req, res) => {
  try {
    const chat = await Chat.findById(req.params.chatId);

    if (!chat) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    if (!chat.participants.some(p => p.toString() === req.userId)) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await Chat.findByIdAndDelete(req.params.chatId);
    res.json({ message: 'Chat deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
