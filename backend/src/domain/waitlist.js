// Who receives the next timed seat offer, and whether a swap may be committed.

function fail(code) {
  return { ok: false, code };
}

function ok(details) {
  return { ok: true, ...details };
}

function offerNext({ queue = [], now = new Date(), offerHours = 24, seatsAvailable = 0 }) {
  const at = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const expired = queue.filter((row) => row.status === 'offered' && new Date(row.expiresAt).getTime() <= at);
  const active = queue.find((row) => row.status === 'offered' && new Date(row.expiresAt).getTime() > at);
  if (active) return { action: 'keep', offer: active, expired };
  const seats = Number(seatsAvailable) + expired.length;
  if (seats <= 0) return { action: expired.length ? 'expire' : 'none', expired };
  const next = queue
    .filter((row) => row.status === 'waiting')
    .sort((a, b) => Number(a.position) - Number(b.position) || Number(a.id) - Number(b.id))[0];
  if (!next) return { action: expired.length ? 'expire' : 'none', expired };
  return {
    action: 'offer',
    studentId: next.studentId,
    waitlistId: next.id,
    expiresAt: new Date(at + Number(offerHours) * 3600 * 1000),
    expired,
  };
}

function offerStillValid(offer, now = new Date()) {
  if (!offer || offer.status !== 'offered') return false;
  return new Date(offer.expiresAt).getTime() > (now instanceof Date ? now.getTime() : new Date(now).getTime());
}

function swapAllowed({ left, right }) {
  if (!left || !right) return fail('NOT_FOUND');
  if (Number(left.studentId) === Number(right.studentId)) return fail('SAME_STUDENT');
  if (Number(left.courseId) !== Number(right.courseId)) return fail('DIFFERENT_COURSE');
  if (Number(left.offeringId) === Number(right.offeringId)) return fail('SAME_SECTION');
  if (left.status !== 'enrolled' || right.status !== 'enrolled') return fail('NOT_ENROLLED');
  return ok();
}

module.exports = { offerNext, offerStillValid, swapAllowed };
