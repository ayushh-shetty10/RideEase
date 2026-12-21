const express = require("express");
const {
    createRide,
    listAvailableRides,
    listMyRides,
    getRide,
    updateRide,
    cancelRide,
    refreshRideRoute,
    getRideMatches,
    getMyRideMatches,
    searchAvailableRides
} = require("../controllers/rideController");
const requireAuth = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);
router.get("/", listAvailableRides);
router.post("/search", searchAvailableRides);
router.get("/mine", listMyRides);
router.get("/matches/mine", getMyRideMatches);
router.post("/", createRide);
router.post("/:id/route", refreshRideRoute);
router.get("/:id/matches", getRideMatches);
router.get("/:id", getRide);
router.patch("/:id", updateRide);
router.patch("/:id/cancel", cancelRide);

module.exports = router;
