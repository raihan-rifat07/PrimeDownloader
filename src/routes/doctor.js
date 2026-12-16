const express = require('express');
const { checkAll } = require('../services/doctor');
const router = express.Router();
router.get('/', async (req, res) => {
  const report = await checkAll();
  res.json(report);
});
module.exports = router;
