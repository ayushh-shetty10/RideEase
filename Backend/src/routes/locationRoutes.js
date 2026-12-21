const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const { searchLocation, suggestLocations } = require("../controllers/locationController");

const router = express.Router();

router.use(requireAuth);
router.get("/search", searchLocation);
router.get("/suggestions", suggestLocations);

module.exports = router;
