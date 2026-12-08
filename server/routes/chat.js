const express = require('express');
const mongoose = require('mongoose');
const { auth, adminAuth } = require('../middleware/auth');
const Message = require('../models/Message');
const User = require('../models/User');
const { rateLimit } = require('../utils/rateLimit');
const { sendNewMessageAlert } = require('../utils/accountEmails');

const router = express.Router();

// Messages between a customer and the team. A conversation's id is the customer's user id.
// The website polls these endpoints; there is no socket server.

const ALERT_GAP_MS = 30 * 60 * 1000;


// The logged-in customer's own conversation.
router.get('/my-history', auth, async (req, res) => {
  const messages = await Message.find({ conversationId: String(req.user._id) }).sort({ createdAt: 1 }).limit(500);
  res.json(messages);
});


// Unread replies from the team, for the badge on the dashboard.
router.get('/unread-count', auth, async (req, res) => {
  const count = await Message.countDocuments({ conversationId: String(req.user._id), isAdmin: true, isRead: false });
  res.json({ count });
});


// Marks the other side's messages as read. Customers can only mark their own conversation.
router.put('/conversations/:conversationId/read', auth, async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const { conversationId } = req.params;
  if (!isAdmin && conversationId !== String(req.user._id)) {
    return res.status(403).json({ message: 'Not allowed' });
  }
  await Message.updateMany({ conversationId, isAdmin: !isAdmin, isRead: false }, { isRead: true });
  res.json({ message: 'Marked as read' });
});


router.post('/conversations/:conversationId/messages', auth,
  rateLimit({ name: 'chat', windowMs: 60 * 1000, max: 20, key: (req) => String(req.user._id) }),
  async (req, res) => {
    const { conversationId } = req.params;
    const isAdmin = req.user.role === 'admin';

    // Customers may only write into their own thread; admins can reply to anyone.
    if (!isAdmin && conversationId !== String(req.user._id)) {
      return res.status(403).json({ message: 'You can only send messages in your own conversation' });
    }
    if (isAdmin && !mongoose.isValidObjectId(conversationId)) {
      return res.status(400).json({ message: 'Invalid conversation' });
    }

    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 2000) {
      return res.status(400).json({ message: 'Message must be between 1 and 2000 characters' });
    }

    const previous = await Message.findOne({ conversationId }).sort({ createdAt: -1 });
    const message = await Message.create({ conversationId, sender: String(req.user._id), content, isAdmin, isRead: false });

    // Email the team about a new customer message, but not for every message in a burst.
    if (!isAdmin && (!previous || previous.isAdmin || Date.now() - previous.createdAt.getTime() > ALERT_GAP_MS)) {
      try {
        await sendNewMessageAlert(req.user, content);
      } catch (error) {
        console.error('[CHAT] Message alert failed:', error.message);
      }
    }

    res.status(201).json(message);
  });


// ---- Admin ----

router.get('/conversations', adminAuth, async (req, res) => {
  const conversations = await Message.aggregate([
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$conversationId',
        lastMessage: { $first: '$content' },
        lastMessageDate: { $first: '$createdAt' },
        unreadCount: {
          $sum: { $cond: [{ $and: [{ $eq: ['$isRead', false] }, { $eq: ['$isAdmin', false] }] }, 1, 0] }
        }
      }
    },
    { $sort: { lastMessageDate: -1 } }
  ]);

  const ids = conversations.map((c) => c._id).filter((id) => mongoose.isValidObjectId(id));
  const users = await User.find({ _id: { $in: ids } }).select('name email phone');
  const userById = new Map(users.map((u) => [String(u._id), u]));

  res.json(conversations.map((c) => ({
    user: userById.get(String(c._id)) || { _id: c._id, name: 'Deleted user', email: '' },
    lastMessage: c.lastMessage,
    lastMessageDate: c.lastMessageDate,
    unreadCount: c.unreadCount
  })));
});


router.get('/history/:userId', adminAuth, async (req, res) => {
  const messages = await Message.find({ conversationId: String(req.params.userId) }).sort({ createdAt: 1 }).limit(500);
  res.json(messages);
});


router.delete('/conversation/:userId', adminAuth, async (req, res) => {
  await Message.deleteMany({ conversationId: String(req.params.userId) });
  res.json({ message: 'Conversation deleted' });
});

module.exports = router;
