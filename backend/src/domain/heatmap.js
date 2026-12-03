function hourOf(value) {
  return Number(String(value || '00:00').slice(0, 2));
}

function covers(meeting, hour) {
  const start = hourOf(meeting.start);
  const endHour = hourOf(meeting.end);
  const endMin = Number(String(meeting.end || '00:00').slice(3, 5)) || 0;
  const end = endMin > 0 ? endHour + 1 : endHour;
  return hour >= start && hour < end;
}

function roomHeatmap({ rooms = [], meetings = [], days = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'], startHour = 8, endHour = 18 }) {
  const slots = [];
  for (let hour = startHour; hour < endHour; hour += 1) slots.push(hour);
  const cells = [];
  const roomStats = [];
  for (const room of rooms) {
    let used = 0;
    const total = days.length * slots.length;
    for (const day of days) {
      for (const hour of slots) {
        const hit = meetings.some((meeting) => Number(meeting.roomId) === Number(room.id) && meeting.day === day && covers(meeting, hour));
        if (hit) used += 1;
        cells.push({ roomId: room.id, code: room.code, day, hour, used: hit });
      }
    }
    const utilization = total ? Math.round((used / total) * 1000) / 10 : 0;
    roomStats.push({
      roomId: room.id,
      code: room.code,
      building: room.building || null,
      name_ar: room.name_ar || null,
      name_en: room.name_en || null,
      used,
      total,
      utilization,
      underused: utilization < 30,
    });
  }
  const byHour = slots.map((hour) => ({
    hour,
    used: cells.filter((cell) => cell.hour === hour && cell.used).length,
  }));
  const peak = byHour.reduce((best, row) => (row.used > best.used ? row : best), { hour: startHour, used: 0 });
  const crowded = roomStats.filter((room) => room.utilization >= 5);
  const quiet = roomStats.filter((room) => room.underused);
  const suggestions = [];
  for (const from of crowded) {
    for (const to of quiet) {
      suggestions.push({
        from: from.code,
        to: to.code,
        fromUtilization: from.utilization,
        toUtilization: to.utilization,
      });
    }
  }
  return {
    days,
    slots,
    cells,
    rooms: roomStats,
    peak,
    underused: roomStats.filter((room) => room.underused),
    suggestions: suggestions.slice(0, 8),
  };
}

module.exports = { roomHeatmap, covers };
