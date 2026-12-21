const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const { getDemandClusters, getDemandCluster } = require("../controllers/demandController");

const router = express.Router();
router.use(requireAuth);
router.get("/clusters", getDemandClusters);
router.get("/clusters/:id", getDemandCluster);

module.exports = router;
