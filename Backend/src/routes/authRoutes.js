const express = require("express");
const {
    register,
    resendCredentials,
    login,
    getCurrentStudent,
    changeTemporaryPassword
} = require("../controllers/authController");
const requireAuth = require("../middleware/authMiddleware");
const { registrationLimiter, credentialResendLimiter } = require("../middleware/authRateLimiters");

const router = express.Router();

router.post("/register", registrationLimiter, register);
router.post("/register/resend", credentialResendLimiter, resendCredentials);
router.post("/login", login);
router.get("/me", requireAuth, getCurrentStudent);
router.post("/change-temporary-password", requireAuth, changeTemporaryPassword);

module.exports = router;
