const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const {
    createJoinRequest,
    listIncomingRequests,
    listSentRequests,
    acceptJoinRequest,
    rejectJoinRequest,
    cancelJoinRequest,
    leaveRide,
    listJoinedRides,
    listConfirmedPassengers,
    estimateJoinFare,
    setActualRideFare
} = require("../controllers/joinRequestController");

const router = express.Router();
router.use(requireAuth);

router.get("/incoming", listIncomingRequests);
router.get("/sent", listSentRequests);
router.get("/joined", listJoinedRides);
router.post("/rides/:rideId", createJoinRequest);
router.get("/rides/:rideId/passengers", listConfirmedPassengers);
router.post("/rides/:rideId/estimate", estimateJoinFare);
router.patch("/rides/:rideId/fare", setActualRideFare);
router.patch("/:id/accept", acceptJoinRequest);
router.patch("/:id/reject", rejectJoinRequest);
router.patch("/:id/cancel", cancelJoinRequest);
router.delete("/rides/:rideId/leave", leaveRide);

module.exports = router;
