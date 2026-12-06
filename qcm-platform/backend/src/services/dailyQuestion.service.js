const prisma = require("../config/db");
const { getFollowIds } = require("./follows.service");

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Jour calendaire en UTC (= heure du Burkina Faso, UTC+0)
function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function dayNumber(key) {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/**
 * Série de jours consécutifs. La série en cours reste « vivante » si l'élève
 * a répondu hier mais pas encore aujourd'hui.
 */
function computeStreaks(answeredDays, today) {
  const nums = [...new Set(answeredDays.map(dayNumber))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const n of nums) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = n;
  }
  let current = 0;
  const t = dayNumber(today);
  if (nums.length && (nums[nums.length - 1] === t || nums[nums.length - 1] === t - 1)) {
    current = run; // `run` correspond à la dernière série calculée
  }
  return { current, best };
}

async function getStats(studentId, today) {
  const rows = await prisma.dailyQuestion.findMany({
    where: { studentId, answeredAt: { not: null } },
    select: { day: true, isCorrect: true },
  });
  const { current, best } = computeStreaks(rows.map((r) => r.day), today);
  return {
    currentStreak: current,
    bestStreak: best,
    totalAnswered: rows.length,
    totalCorrect: rows.filter((r) => r.isCorrect).length,
  };
}

// Questions candidates : suivies par l'élève si possible, jamais déjà tirées si possible
async function pickQuestionId(studentId) {
  const follows = await getFollowIds(studentId);
  const followFilter = [
    ...(follows.domainIds.length ? [{ domainId: { in: follows.domainIds } }] : []),
    ...(follows.themeIds.length ? [{ themeId: { in: follows.themeIds } }] : []),
  ];

  const past = await prisma.dailyQuestion.findMany({ where: { studentId }, select: { questionId: true } });
  const seen = past.map((p) => p.questionId);

  const attempts = [
    ...(followFilter.length ? [{ OR: followFilter, id: { notIn: seen } }] : []),
    { id: { notIn: seen } },
    ...(followFilter.length ? [{ OR: followFilter }] : []),
    {},
  ];

  for (const extra of attempts) {
    const rows = await prisma.question.findMany({
      where: { status: "validee", ...extra },
      select: { id: true },
      take: 5000,
    });
    if (rows.length) return rows[Math.floor(Math.random() * rows.length)].id;
  }
  return null;
}

async function loadQuestion(questionId) {
  return prisma.question.findUnique({
    where: { id: questionId },
    include: {
      options: { orderBy: { sortOrder: "asc" } },
      domain: { select: { name: true } },
      theme: { select: { name: true } },
      level: { select: { name: true } },
    },
  });
}

// Les bonnes réponses ne sont envoyées qu'après la réponse de l'élève
function present(row, question, stats) {
  const answered = row.answeredAt !== null;
  const base = {
    day: row.day,
    available: true,
    answered,
    stats,
    question: {
      id: question.id,
      statement: question.statement,
      difficulty: question.difficulty,
      domain: question.domain?.name || null,
      theme: question.theme?.name || null,
      level: question.level?.name || null,
      options: question.options.map((o) => ({ id: o.id, label: o.label })),
    },
  };
  if (!answered) return base;
  return {
    ...base,
    result: {
      isCorrect: row.isCorrect,
      selectedOptionId: row.selectedOptionId,
      correctOptionIds: question.options.filter((o) => o.isCorrect).map((o) => o.id),
      explanation: question.explanation || null,
    },
  };
}

async function getToday({ studentId }) {
  const today = todayKey();
  let row = await prisma.dailyQuestion.findUnique({ where: { studentId_day: { studentId, day: today } } });

  if (!row) {
    const questionId = await pickQuestionId(studentId);
    if (!questionId) return { day: today, available: false, stats: await getStats(studentId, today) };
    try {
      row = await prisma.dailyQuestion.create({ data: { studentId, day: today, questionId } });
    } catch (err) {
      // Deux requêtes simultanées : l'autre a gagné, on relit sa ligne
      if (err.code !== "P2002") throw err;
      row = await prisma.dailyQuestion.findUnique({ where: { studentId_day: { studentId, day: today } } });
    }
  }

  const question = await loadQuestion(row.questionId);
  if (!question) return { day: today, available: false, stats: await getStats(studentId, today) };
  return present(row, question, await getStats(studentId, today));
}

async function answer({ studentId, selectedOptionId }) {
  if (typeof selectedOptionId !== "string" || !selectedOptionId) {
    throw httpError(400, "Choisissez une réponse.");
  }
  const today = todayKey();
  const row = await prisma.dailyQuestion.findUnique({ where: { studentId_day: { studentId, day: today } } });
  if (!row) throw httpError(400, "Aucune question du jour ouverte. Rechargez la page.");
  if (row.answeredAt) throw httpError(409, "Vous avez déjà répondu à la question du jour.");

  const question = await loadQuestion(row.questionId);
  if (!question) throw httpError(404, "Question introuvable.");
  const chosen = question.options.find((o) => o.id === selectedOptionId);
  if (!chosen) throw httpError(400, "Cette réponse ne correspond pas à la question.");

  // Garde atomique : une seule réponse par jour, même en cas de double clic
  const updated = await prisma.dailyQuestion.updateMany({
    where: { id: row.id, answeredAt: null },
    data: { selectedOptionId, isCorrect: chosen.isCorrect, answeredAt: new Date() },
  });
  if (updated.count === 0) throw httpError(409, "Vous avez déjà répondu à la question du jour.");

  const fresh = await prisma.dailyQuestion.findUnique({ where: { id: row.id } });
  return present(fresh, question, await getStats(studentId, today));
}

module.exports = { getToday, answer, computeStreaks, todayKey };
