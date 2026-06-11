const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");

test("validates required event fields and chronological time", () => {
  const errors = core.validateEventInput({
    date: "2026-06-11",
    startTime: "14:00",
    endTime: "13:00",
    type: "工作",
    title: "项目复盘",
  });

  assert.deepEqual(errors, ["结束时间必须晚于开始时间"]);
});

test("normalizes event duration in minutes", () => {
  const event = core.normalizeEvent({
    id: "fixed-id",
    date: "2026-06-11",
    startTime: "09:15",
    endTime: "11:00",
    type: "学习",
    title: "阅读资料",
    note: "  重点章节  ",
  });

  assert.equal(event.id, "fixed-id");
  assert.equal(event.minutes, 105);
  assert.equal(event.note, "重点章节");
});

test("builds Monday-first week range", () => {
  const range = core.getPeriodRange("week", "2026-06-11");

  assert.equal(range.start, "2026-06-08");
  assert.equal(range.end, "2026-06-14");
});

test("aggregates schedule time by type for day, week, and month", () => {
  const events = [
    { date: "2026-06-11", startTime: "09:00", endTime: "11:00", type: "工作", title: "A" },
    { date: "2026-06-11", startTime: "13:00", endTime: "14:30", type: "学习", title: "B" },
    { date: "2026-06-12", startTime: "18:00", endTime: "19:00", type: "运动", title: "C" },
    { date: "2026-07-01", startTime: "09:00", endTime: "10:00", type: "工作", title: "D" },
  ];

  const day = core.aggregateByType(events, "day", "2026-06-11");
  const week = core.aggregateByType(events, "week", "2026-06-11");
  const month = core.aggregateByType(events, "month", "2026-06-11");

  assert.equal(day.totalMinutes, 210);
  assert.deepEqual(
    day.rows.map((row) => [row.type, row.minutes]),
    [
      ["工作", 120],
      ["学习", 90],
    ],
  );
  assert.equal(week.totalMinutes, 270);
  assert.equal(month.events.length, 3);
});

test("creates a 42-day calendar matrix with outside days", () => {
  const matrix = core.buildMonthMatrix(2026, 5);

  assert.equal(matrix.length, 42);
  assert.equal(matrix[0].date, "2026-06-01");
  assert.equal(matrix.at(-1).date, "2026-07-12");
  assert.equal(matrix.at(-1).isCurrentMonth, false);
});

test("marks weekends and fixed public holidays in the calendar matrix", () => {
  const june = core.buildMonthMatrix(2026, 5);
  const october = core.buildMonthMatrix(2026, 9);

  assert.equal(june.find((day) => day.date === "2026-06-13").isHoliday, true);
  assert.equal(june.find((day) => day.date === "2026-06-15").isHoliday, false);
  assert.equal(october.find((day) => day.date === "2026-10-01").isHoliday, true);
  assert.equal(core.isHolidayDate("2026-01-01"), true);
});
