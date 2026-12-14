const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { rateLimit, clientIp } = require('../utils/rateLimit');
const admissions = require('../services/features/admissions');
const billing = require('../services/features/billing');
const curriculum = require('../services/features/curriculum');
const documents = require('../services/features/documents');
const study = require('../services/features/study');
const waitlist = require('../services/features/waitlist');
const { loadLimits, registrationHold, resultsAreHidden } = require('../services/features/regulationStore');
const { concealReadiness } = require('../domain/skillPassport');
const { getStanding } = require('../services/gpa');
const { creditCap } = require('../domain/registrationRules');
const db = require('../config/db');
const { occupying } = require('../domain/enrollment');

const staff = authorize('admin', 'affairs');
const readers = authorize('admin', 'affairs', 'management');

router.get('/features/verify/:serial', async (req, res) => {
  res.json(await documents.verify(req.params.serial));
});

router.get('/features/admissions/programs', async (req, res) => {
  res.json(await admissions.publicPrograms());
});

router.post('/features/admissions/apply', async (req, res) => {
  if (!rateLimit(`apply:${clientIp(req)}`, 8, 60 * 60 * 1000)) throw new HttpError(429, 'RATE_LIMIT');
  res.status(201).json(await admissions.apply(req.body || {}));
});

router.use('/features', authenticate);

router.get('/features/registration/status', authorize('student'), async (req, res) => {
  const limits = await loadLimits(db);
  const standing = await getStanding(db, req.user.id);
  const hold = await registrationHold(db, req.user.id);
  const [[sem]] = await db.query(
    `SELECT id, name_ar, name_en, registration_start, registration_end, drop_end,
            (CURDATE() BETWEEN registration_start AND registration_end) AS add_open,
            (CURDATE() BETWEEN registration_start AND COALESCE(drop_end, registration_end)) AS drop_open
     FROM semesters WHERE is_current = 1 LIMIT 1`
  );
  let credits = 0;
  if (sem) {
    const [[row]] = await db.query(
      `SELECT COALESCE(SUM(c.credit_hours), 0) AS credits
       FROM enrollments e JOIN course_offerings o ON o.id = e.offering_id JOIN courses c ON c.id = o.course_id
       WHERE e.student_id = ? AND o.semester_id = ? AND ${occupying('e.status')}`,
      [req.user.id, sem.id]
    );
    credits = Number(row.credits);
  }
  const hidden = !!(hold && hold.hidesResults);
  res.json({
    semester: sem || null,
    credits,
    minCredits: limits.minCredits,
    maxCredits: creditCap(standing.cgpa, limits.creditBands),
    gpa: hidden ? null : standing.cgpa,
    results_hidden: hidden,
    hold,
  });
});

router.get('/features/schedules/options', authorize('student'), async (req, res) => {
  res.json(await study.scheduleOptions(req.user.id));
});

router.post('/features/schedules/build', authorize('student'), async (req, res) => {
  res.json(await study.buildFor(req.user.id, req.body || {}));
});

router.post('/features/schedules/commit', authorize('student'), async (req, res) => {
  res.json(await study.commitSchedule(req.user.id, req.body?.offeringIds || [], !!req.body?.confirm));
});

router.get('/features/audit/me', authorize('student'), async (req, res) => {
  if (await resultsAreHidden(db, req.user.id)) throw new HttpError(403, 'RESULTS_HIDDEN');
  res.json(await study.auditFor(req.user.id));
});

router.get('/features/audit/:studentId', authorize('admin', 'affairs', 'advisor'), async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (req.user.role === 'advisor') {
    const [[link]] = await db.query(
      'SELECT student_id FROM advisor_students WHERE advisor_id = ? AND student_id = ?',
      [req.user.id, studentId]
    );
    if (!link) throw new HttpError(403, 'FORBIDDEN');
  }
  res.json(await study.auditFor(studentId));
});

router.post('/features/what-if', authorize('student'), async (req, res) => {
  if (await resultsAreHidden(db, req.user.id)) throw new HttpError(403, 'RESULTS_HIDDEN');
  res.json(await study.whatIf(req.user.id, req.body || {}));
});

router.get('/features/passport/me', authorize('student'), async (req, res) => {
  const data = await study.passport(req.user.id);
  res.json(await resultsAreHidden(db, req.user.id) ? concealReadiness(data) : data);
});

router.get('/features/attendance/me', authorize('student'), async (req, res) => {
  res.json(await study.attendanceMe(req.user.id));
});

router.get('/features/billing/me', authorize('student'), async (req, res) => {
  res.json(await billing.statement(req.user.id));
});

router.get('/features/billing/:studentId', staff, async (req, res) => {
  res.json(await billing.statement(Number(req.params.studentId)));
});

router.post('/features/billing/:studentId/payments', staff, async (req, res) => {
  res.status(201).json(await billing.recordPayment(Number(req.params.studentId), req.body || {}));
});

router.put('/features/billing/:studentId/hold', staff, async (req, res) => {
  res.json(await billing.setHold(Number(req.params.studentId), req.body || {}));
});

router.delete('/features/billing/:studentId/hold', staff, async (req, res) => {
  await billing.clearHold(Number(req.params.studentId));
  res.json({ cleared: true });
});

router.get('/features/waitlist/me', authorize('student'), async (req, res) => {
  res.json({ queue: await waitlist.listMine(req.user.id), swaps: await waitlist.listSwaps(req.user.id) });
});

router.post('/features/waitlist', authorize('student'), async (req, res) => {
  res.status(201).json(await waitlist.join(req.user.id, Number(req.body?.offering_id)));
});

router.post('/features/waitlist/:id/accept', authorize('student'), async (req, res) => {
  res.json(await waitlist.acceptOffer(req.user.id, Number(req.params.id)));
});

router.post('/features/swaps', authorize('student'), async (req, res) => {
  res.status(201).json(await waitlist.requestSwap(req.user.id, Number(req.body?.enrollment_id), Number(req.body?.their_enrollment_id)));
});

router.post('/features/swaps/:id', authorize('student'), async (req, res) => {
  res.json(await waitlist.confirmSwap(req.user.id, Number(req.params.id), !!req.body?.accept));
});

router.post('/features/documents', authorize('student'), async (req, res) => {
  const issued = await documents.issue(req.user.id, req.body?.kind);
  if (req.body?.format === 'json') {
    return res.json({ serial: issued.serial, hash: issued.hash, url: issued.url });
  }
  res.set('Content-Disposition', `attachment; filename="${issued.serial}.pdf"`);
  res.type('application/pdf');
  res.send(Buffer.from(issued.pdf));
});

router.get('/features/faculties', readers, async (req, res) => res.json(await curriculum.listFaculties()));
router.post('/features/faculties', authorize('admin'), async (req, res) => {
  res.status(201).json(await curriculum.saveFaculty(req.body || {}));
});
router.put('/features/departments/:id/faculty', authorize('admin'), async (req, res) => {
  await curriculum.assignDepartment(Number(req.params.id), req.body?.faculty_id || null);
  res.json({ ok: true });
});
router.get('/features/programs', readers, async (req, res) => res.json(await curriculum.listPrograms()));
router.post('/features/programs', authorize('admin'), async (req, res) => {
  res.status(201).json(await curriculum.saveProgram(req.body || {}));
});
router.get('/features/programs/:id/requirements', readers, async (req, res) => {
  res.json(await curriculum.requirements(Number(req.params.id)));
});
router.post('/features/programs/:id/requirements', authorize('admin'), async (req, res) => {
  res.status(201).json(await curriculum.addRequirement(Number(req.params.id), req.body || {}));
});
router.delete('/features/requirements/:id', authorize('admin'), async (req, res) => {
  await curriculum.removeRequirement(Number(req.params.id));
  res.json({ ok: true });
});
router.put('/features/courses/:id/coreqs', authorize('admin'), async (req, res) => {
  res.json(await curriculum.setCoreqs(Number(req.params.id), req.body?.corequisite_ids || []));
});
router.put('/features/courses/:id/weights', authorize('admin'), async (req, res) => {
  res.json({ weights: await curriculum.setWeights(Number(req.params.id), req.body?.weights) });
});
router.get('/features/curriculum/graph', readers, async (req, res) => res.json(await curriculum.graph()));

router.get('/features/regulations', authenticate, async (req, res) => {
  res.json(await curriculum.listRegulations());
});
router.post('/features/regulations', authorize('admin'), async (req, res) => {
  res.status(201).json(await curriculum.saveRegulation(req.body || {}));
});

router.get('/features/admissions', staff, async (req, res) => {
  res.json(await admissions.listApplications(req.query.status));
});
router.post('/features/admissions/:id/review', staff, async (req, res) => {
  res.json(await admissions.review(Number(req.params.id), req.user.id, req.body || {}));
});

router.get('/features/radar', authorize('admin', 'affairs', 'advisor', 'management'), async (req, res) => {
  if (req.user.role === 'advisor') {
    return res.json(await study.radar('AND u.id IN (SELECT student_id FROM advisor_students WHERE advisor_id = ?)', [req.user.id]));
  }
  res.json(await study.radar('', []));
});

router.get('/features/heatmap', readers, async (req, res) => res.json(await study.heatmap()));
router.get('/features/overview', authorize('admin', 'management'), async (req, res) => res.json(await study.overview()));

router.get('/features/affairs/summary', staff, async (req, res) => {
  const [pending, holds, invoices] = await Promise.all([
    db.query("SELECT COUNT(*) AS n FROM admission_applications WHERE status = 'pending'"),
    db.query('SELECT COUNT(*) AS n FROM financial_holds WHERE blocks_registration = 1'),
    db.query("SELECT COUNT(*) AS n FROM invoices WHERE status <> 'paid'"),
  ]);
  res.json({
    pendingApplications: Number(pending[0][0].n),
    holds: Number(holds[0][0].n),
    openInvoices: Number(invoices[0][0].n),
  });
});

module.exports = router;
