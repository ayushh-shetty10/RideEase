const express = require("express");
const {
    getProfile,
    updateProfile,
    updatePreferences
} = require("../controllers/profileController");
const requireAuth = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);
router.get("/", getProfile);
router.patch("/", updateProfile);
router.patch("/preferences", updatePreferences);

module.exports = router;
