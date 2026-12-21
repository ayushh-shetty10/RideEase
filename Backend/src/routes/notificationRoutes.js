const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const { getNotificationCounts } = require("../controllers/notificationController");

const router = express.Router();
router.use(requireAuth);
router.get("/counts", getNotificationCounts);

module.exports = router;
