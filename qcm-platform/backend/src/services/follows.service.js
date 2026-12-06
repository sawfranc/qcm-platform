const prisma = require("../config/db");

const MAX_FOLLOWS = 60;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function cleanIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v) => typeof v === "string" && v.length > 0))];
}

async function getFollowIds(studentId) {
  const [domains, themes] = await Promise.all([
    prisma.followedDomain.findMany({ where: { studentId }, select: { domainId: true } }),
    prisma.followedTheme.findMany({ where: { studentId }, select: { themeId: true } }),
  ]);
  return { domainIds: domains.map((d) => d.domainId), themeIds: themes.map((t) => t.themeId) };
}

/**
 * Remplace la liste des matières et thématiques suivies par l'élève.
 * Les identifiants inconnus (ou matières désactivées) sont refusés.
 */
async function setFollows({ studentId, domainIds, themeIds }) {
  const dIds = cleanIds(domainIds);
  const tIds = cleanIds(themeIds);
  if (dIds.length + tIds.length > MAX_FOLLOWS) {
    throw httpError(400, `Vous pouvez suivre ${MAX_FOLLOWS} éléments au maximum.`);
  }

  const [domains, themes] = await Promise.all([
    dIds.length ? prisma.domain.findMany({ where: { id: { in: dIds }, isActive: true }, select: { id: true } }) : [],
    tIds.length ? prisma.theme.findMany({ where: { id: { in: tIds }, domain: { isActive: true } }, select: { id: true } }) : [],
  ]);
  if (domains.length !== dIds.length) throw httpError(400, "Une des matières choisies n'existe pas.");
  if (themes.length !== tIds.length) throw httpError(400, "Une des thématiques choisies n'existe pas.");

  await prisma.$transaction([
    prisma.followedDomain.deleteMany({ where: { studentId } }),
    prisma.followedTheme.deleteMany({ where: { studentId } }),
    ...(dIds.length
      ? [prisma.followedDomain.createMany({ data: dIds.map((domainId) => ({ studentId, domainId })) })]
      : []),
    ...(tIds.length
      ? [prisma.followedTheme.createMany({ data: tIds.map((themeId) => ({ studentId, themeId })) })]
      : []),
  ]);

  return getFollows({ studentId });
}

/**
 * Éléments suivis, avec pour chacun : questions disponibles et réussite de l'élève.
 */
async function getFollows({ studentId }) {
  const [followedDomains, followedThemes] = await Promise.all([
    prisma.followedDomain.findMany({
      where: { studentId, domain: { isActive: true } },
      include: { domain: { select: { id: true, name: true } } },
    }),
    prisma.followedTheme.findMany({
      where: { studentId, theme: { domain: { isActive: true } } },
      include: { theme: { select: { id: true, name: true, domain: { select: { id: true, name: true } } } } },
    }),
  ]);

  const domainIds = followedDomains.map((f) => f.domain.id);
  const themeIds = followedThemes.map((f) => f.theme.id);

  let available = { domains: new Map(), themes: new Map() };
  const stats = { domains: new Map(), themes: new Map() };

  if (domainIds.length || themeIds.length) {
    const [domainCounts, themeCounts, answers] = await Promise.all([
      domainIds.length
        ? prisma.question.groupBy({
            by: ["domainId"],
            where: { status: "validee", domainId: { in: domainIds } },
            _count: { _all: true },
          })
        : [],
      themeIds.length
        ? prisma.question.groupBy({
            by: ["themeId"],
            where: { status: "validee", themeId: { in: themeIds } },
            _count: { _all: true },
          })
        : [],
      prisma.sessionAnswer.findMany({
        where: {
          session: { studentId, status: "terminee" },
          question: {
            OR: [
              ...(domainIds.length ? [{ domainId: { in: domainIds } }] : []),
              ...(themeIds.length ? [{ themeId: { in: themeIds } }] : []),
            ],
          },
        },
        orderBy: { answeredAt: "desc" },
        take: 5000,
        select: { isCorrect: true, question: { select: { domainId: true, themeId: true } } },
      }),
    ]);

    available = {
      domains: new Map(domainCounts.map((c) => [c.domainId, c._count._all])),
      themes: new Map(themeCounts.map((c) => [c.themeId, c._count._all])),
    };

    const bump = (map, key, isCorrect) => {
      if (!map.has(key)) map.set(key, { total: 0, correct: 0 });
      const e = map.get(key);
      e.total += 1;
      if (isCorrect) e.correct += 1;
    };
    for (const a of answers) {
      bump(stats.domains, a.question.domainId, a.isCorrect);
      bump(stats.themes, a.question.themeId, a.isCorrect);
    }
  }

  const build = (map, id) => {
    const e = map.get(id);
    return e
      ? { answered: e.total, successRate: Math.round((e.correct / e.total) * 100) }
      : { answered: 0, successRate: null };
  };

  const items = [
    ...followedDomains.map((f) => ({
      type: "domain",
      id: f.domain.id,
      name: f.domain.name,
      available: available.domains.get(f.domain.id) || 0,
      ...build(stats.domains, f.domain.id),
    })),
    ...followedThemes.map((f) => ({
      type: "theme",
      id: f.theme.id,
      name: f.theme.name,
      domainId: f.theme.domain.id,
      domainName: f.theme.domain.name,
      available: available.themes.get(f.theme.id) || 0,
      ...build(stats.themes, f.theme.id),
    })),
  ];

  return { domainIds, themeIds, items };
}

module.exports = { getFollows, setFollows, getFollowIds };
