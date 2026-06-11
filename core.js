(function initScheduleCore(root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = core;
  }
  root.ScheduleCore = core;
})(typeof globalThis !== "undefined" ? globalThis : window, function buildCore() {
  const DEFAULT_TYPES = [
    { name: "工作", color: "#7c3aed" },
    { name: "学习", color: "#5b5bd6" },
    { name: "运动", color: "#8b5cf6" },
    { name: "休息", color: "#a855f7" },
    { name: "家务", color: "#9333ea" },
    { name: "社交", color: "#c026d3" },
    { name: "其他", color: "#6d5dfc" },
  ];

  const TYPE_COLORS = DEFAULT_TYPES.reduce((map, item) => {
    map[item.name] = item.color;
    return map;
  }, {});

  const FIXED_HOLIDAY_DATES = new Set(["01-01", "05-01", "10-01", "10-02", "10-03"]);

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function parseDate(dateString) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString || "");
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
      return null;
    }
    return date;
  }

  function formatDate(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  function compareDateStrings(a, b) {
    return a.localeCompare(b);
  }

  function isHolidayDate(dateString) {
    const date = parseDate(dateString);
    if (!date) return false;
    const day = date.getDay();
    return day === 0 || day === 6 || FIXED_HOLIDAY_DATES.has(dateString.slice(5));
  }

  function minutesFromTime(time) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || "");
    if (!match) return NaN;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function minutesBetween(startTime, endTime) {
    const start = minutesFromTime(startTime);
    const end = minutesFromTime(endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
    return end - start;
  }

  function formatMinutes(minutes) {
    if (!minutes) return "0 小时";
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours && rest) return `${hours} 小时 ${rest} 分钟`;
    if (hours) return `${hours} 小时`;
    return `${rest} 分钟`;
  }

  function getTypeColor(type) {
    if (TYPE_COLORS[type]) return TYPE_COLORS[type];
    let hash = 0;
    for (let index = 0; index < String(type).length; index += 1) {
      hash = (hash * 31 + String(type).charCodeAt(index)) % 360;
    }
    return `hsl(${hash}, 48%, 43%)`;
  }

  function validateEventInput(input) {
    const errors = [];
    if (!parseDate(input.date)) errors.push("请选择有效日期");
    if (!input.title || !input.title.trim()) errors.push("请输入日程名称");
    if (!input.type || !input.type.trim()) errors.push("请选择日程类型");
    if (!Number.isFinite(minutesFromTime(input.startTime))) errors.push("请选择开始时间");
    if (!Number.isFinite(minutesFromTime(input.endTime))) errors.push("请选择结束时间");
    if (
      Number.isFinite(minutesFromTime(input.startTime)) &&
      Number.isFinite(minutesFromTime(input.endTime)) &&
      minutesBetween(input.startTime, input.endTime) === 0
    ) {
      errors.push("结束时间必须晚于开始时间");
    }
    return errors;
  }

  function normalizeEvent(input) {
    const duration = minutesBetween(input.startTime, input.endTime);
    return {
      id: input.id || `event-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      type: input.type.trim(),
      title: input.title.trim(),
      note: (input.note || "").trim(),
      minutes: duration,
      updatedAt: new Date().toISOString(),
    };
  }

  function sortEvents(events) {
    return [...events].sort((a, b) => {
      const byDate = compareDateStrings(a.date, b.date);
      if (byDate !== 0) return byDate;
      return a.startTime.localeCompare(b.startTime);
    });
  }

  function getPeriodRange(mode, anchorDateString) {
    const anchor = parseDate(anchorDateString);
    if (!anchor) throw new Error("Invalid anchor date");

    if (mode === "day") {
      return {
        start: formatDate(anchor),
        end: formatDate(anchor),
        label: `${anchor.getFullYear()}年${anchor.getMonth() + 1}月${anchor.getDate()}日`,
      };
    }

    if (mode === "week") {
      const mondayOffset = (anchor.getDay() + 6) % 7;
      const start = addDays(anchor, -mondayOffset);
      const end = addDays(start, 6);
      return {
        start: formatDate(start),
        end: formatDate(end),
        label: `${formatDate(start)} 至 ${formatDate(end)}`,
      };
    }

    if (mode === "month") {
      const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
      const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
      return {
        start: formatDate(start),
        end: formatDate(end),
        label: `${anchor.getFullYear()}年${anchor.getMonth() + 1}月`,
      };
    }

    throw new Error(`Unsupported mode: ${mode}`);
  }

  function filterEventsByRange(events, startDate, endDate) {
    return sortEvents(events).filter(
      (event) => compareDateStrings(event.date, startDate) >= 0 && compareDateStrings(event.date, endDate) <= 0,
    );
  }

  function aggregateByType(events, mode, anchorDateString) {
    const range = getPeriodRange(mode, anchorDateString);
    const scopedEvents = filterEventsByRange(events, range.start, range.end);
    const totals = new Map();

    scopedEvents.forEach((event) => {
      const minutes = event.minutes || minutesBetween(event.startTime, event.endTime);
      totals.set(event.type, (totals.get(event.type) || 0) + minutes);
    });

    const rows = Array.from(totals.entries())
      .map(([type, minutes]) => ({
        type,
        minutes,
        color: getTypeColor(type),
      }))
      .sort((a, b) => b.minutes - a.minutes || a.type.localeCompare(b.type, "zh-Hans-CN"));

    return {
      range,
      events: scopedEvents,
      rows,
      totalMinutes: rows.reduce((sum, row) => sum + row.minutes, 0),
    };
  }

  function buildMonthMatrix(year, monthIndex) {
    const first = new Date(year, monthIndex, 1);
    const gridStartOffset = (first.getDay() + 6) % 7;
    const gridStart = addDays(first, -gridStartOffset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = addDays(gridStart, index);
      return {
        date: formatDate(date),
        day: date.getDate(),
        isCurrentMonth: date.getMonth() === monthIndex,
        isHoliday: isHolidayDate(formatDate(date)),
      };
    });
  }

  return {
    DEFAULT_TYPES,
    aggregateByType,
    buildMonthMatrix,
    filterEventsByRange,
    formatDate,
    formatMinutes,
    getPeriodRange,
    getTypeColor,
    isHolidayDate,
    minutesBetween,
    normalizeEvent,
    parseDate,
    sortEvents,
    validateEventInput,
  };
});
