const express = require("express");
const { authenticate } = require("../middleware/auth.middleware");
const { allowRoles } = require("../middleware/rbac.middleware");
const controller = require("../controllers/follows.controller");

const router = express.Router();

router.use(authenticate, allowRoles("eleve"));

router.get("/", controller.getDaily);
router.post("/answer", controller.answerDaily);

module.exports = router;
