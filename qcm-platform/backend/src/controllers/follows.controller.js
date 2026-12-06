const followsService = require("../services/follows.service");
const dailyService = require("../services/dailyQuestion.service");

const handler = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

const getFollows = handler(async (req, res) => {
  res.json(await followsService.getFollows({ studentId: req.user.id }));
});

const putFollows = handler(async (req, res) => {
  const { domainIds, themeIds } = req.body || {};
  res.json(await followsService.setFollows({ studentId: req.user.id, domainIds, themeIds }));
});

const getDaily = handler(async (req, res) => {
  res.json(await dailyService.getToday({ studentId: req.user.id }));
});

const answerDaily = handler(async (req, res) => {
  const { selectedOptionId } = req.body || {};
  res.status(201).json(await dailyService.answer({ studentId: req.user.id, selectedOptionId }));
});

module.exports = { getFollows, putFollows, getDaily, answerDaily };
