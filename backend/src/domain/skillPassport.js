function round1(value) {
  return Math.round(value * 10) / 10;
}

// skills: [{ weight, earned }] where earned is 0, 0.5 (in progress), or 1.
function readiness(tracks = []) {
  return tracks.map((track) => {
    const skills = track.skills || [];
    const total = skills.reduce((sum, skill) => sum + Number(skill.weight || 0), 0);
    const got = skills.reduce((sum, skill) => sum + Number(skill.weight || 0) * Number(skill.earned || 0), 0);
    return {
      code: track.code,
      name_ar: track.name_ar,
      name_en: track.name_en,
      percent: total ? round1((got / total) * 100) : 0,
      skills: skills.map((skill) => ({
        code: skill.code,
        name_ar: skill.name_ar,
        name_en: skill.name_en,
        weight: Number(skill.weight || 0),
        earned: Number(skill.earned || 0),
      })),
    };
  });
}

function concealReadiness(tracks = []) {
  return tracks.map((track) => ({
    ...track,
    percent: 0,
    skills: (track.skills || []).map((skill) => ({ ...skill, earned: 0 })),
  }));
}

module.exports = { readiness, concealReadiness };
