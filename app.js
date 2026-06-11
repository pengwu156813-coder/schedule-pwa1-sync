(function initScheduleApp() {
  const core = window.ScheduleCore;
  const STORAGE_KEY = "personal-schedule-events-v1";
  const LOCAL_UPDATED_KEY = "personal-schedule-updated-at-v1";
  const SYNC_CONFIG_KEY = "personal-schedule-sync-config-v1";
  const SYNC_TABLE = "schedule_profiles";
  const state = {
    events: [],
    currentMonth: new Date(),
    selectedDate: core.formatDate(new Date()),
    statsMode: "week",
    localUpdatedAt: "",
    syncConfig: null,
    syncTimer: null,
    installPrompt: null,
  };

  const els = {};

  function queryElements() {
    [
      "todayLabel",
      "monthLabel",
      "prevMonth",
      "nextMonth",
      "jumpToday",
      "calendarGrid",
      "scheduleForm",
      "eventId",
      "eventDate",
      "startTime",
      "endTime",
      "eventType",
      "customTypeRow",
      "customType",
      "eventTitle",
      "eventNote",
      "formTitle",
      "formError",
      "submitButton",
      "resetForm",
      "selectedDayLabel",
      "dayAgendaList",
      "agendaItemTemplate",
      "statsAnchor",
      "periodLabel",
      "totalHours",
      "eventCount",
      "typeCount",
      "chartArea",
      "statsEmpty",
      "syncStatus",
      "syncUrl",
      "syncAnonKey",
      "syncSpace",
      "syncSaveConfig",
      "syncNow",
      "syncNote",
      "installApp",
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });
    els.modeButtons = Array.from(document.querySelectorAll("[data-mode]"));
  }

  function loadEvents() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      state.events = Array.isArray(stored) ? stored : [];
    } catch {
      state.events = [];
    }
    state.localUpdatedAt = localStorage.getItem(LOCAL_UPDATED_KEY) || "";
  }

  function persistLocalEvents(markChanged = false) {
    if (markChanged) {
      state.localUpdatedAt = new Date().toISOString();
      localStorage.setItem(LOCAL_UPDATED_KEY, state.localUpdatedAt);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.events));
  }

  function saveEvents() {
    persistLocalEvents(true);
    scheduleCloudSync();
  }

  function loadSyncConfig() {
    try {
      const config = JSON.parse(localStorage.getItem(SYNC_CONFIG_KEY) || "null");
      if (config && config.url && config.anonKey && config.space) {
        state.syncConfig = config;
      }
    } catch {
      state.syncConfig = null;
    }
  }

  function saveSyncConfig() {
    const config = {
      url: els.syncUrl.value.trim().replace(/\/$/, ""),
      anonKey: els.syncAnonKey.value.trim(),
      space: els.syncSpace.value.trim(),
    };
    if (!config.url || !config.anonKey || !config.space) {
      setSyncStatus("请补全同步配置", true);
      return;
    }
    state.syncConfig = config;
    localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
    setSyncStatus("配置已保存，准备同步");
    syncCloud();
  }

  function hydrateSyncForm() {
    if (!state.syncConfig) return;
    els.syncUrl.value = state.syncConfig.url || "";
    els.syncAnonKey.value = state.syncConfig.anonKey || "";
    els.syncSpace.value = state.syncConfig.space || "";
    setSyncStatus("云同步已配置");
  }

  function setSyncStatus(text, isError = false) {
    els.syncStatus.textContent = text;
    els.syncStatus.classList.toggle("error", isError);
  }

  function getSyncEndpoint(query = "") {
    const base = `${state.syncConfig.url}/rest/v1/${SYNC_TABLE}`;
    return query ? `${base}?${query}` : base;
  }

  function getSyncHeaders(extra = {}) {
    return {
      apikey: state.syncConfig.anonKey,
      Authorization: `Bearer ${state.syncConfig.anonKey}`,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  function encodeFilterValue(value) {
    return encodeURIComponent(value).replace(/\./g, "%2E");
  }

  function normalizeCloudPayload(payload) {
    return {
      events: Array.isArray(payload?.events) ? payload.events : [],
      updatedAt: payload?.updatedAt || "",
    };
  }

  async function fetchCloudProfile() {
    const query = `sync_key=eq.${encodeFilterValue(state.syncConfig.space)}&select=payload,updated_at`;
    const response = await fetch(getSyncEndpoint(query), {
      headers: getSyncHeaders(),
    });
    if (!response.ok) throw new Error(`云端读取失败 ${response.status}`);
    const rows = await response.json();
    return rows[0] || null;
  }

  async function pushCloudProfile() {
    const updatedAt = state.localUpdatedAt || new Date().toISOString();
    const body = {
      sync_key: state.syncConfig.space,
      payload: {
        events: state.events,
        updatedAt,
      },
      updated_at: updatedAt,
    };
    const response = await fetch(getSyncEndpoint("on_conflict=sync_key"), {
      method: "POST",
      headers: getSyncHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`云端写入失败 ${response.status}`);
  }

  async function syncCloud() {
    if (!state.syncConfig) {
      setSyncStatus("本地模式");
      return;
    }
    try {
      setSyncStatus("同步中...");
      const profile = await fetchCloudProfile();
      if (!profile) {
        if (!state.localUpdatedAt) {
          state.localUpdatedAt = new Date().toISOString();
          localStorage.setItem(LOCAL_UPDATED_KEY, state.localUpdatedAt);
        }
        await pushCloudProfile();
        setSyncStatus("已上传到云端");
        return;
      }

      const cloud = normalizeCloudPayload(profile.payload);
      const cloudUpdatedAt = cloud.updatedAt || profile.updated_at || "";
      if (cloudUpdatedAt > state.localUpdatedAt) {
        state.events = core.sortEvents(cloud.events);
        state.localUpdatedAt = cloudUpdatedAt;
        localStorage.setItem(LOCAL_UPDATED_KEY, state.localUpdatedAt);
        persistLocalEvents(false);
        renderAll();
        setSyncStatus("已从云端更新");
      } else if (state.localUpdatedAt > cloudUpdatedAt) {
        await pushCloudProfile();
        setSyncStatus("已同步到云端");
      } else {
        setSyncStatus("已同步");
      }
    } catch (error) {
      setSyncStatus("同步失败", true);
      els.syncNote.textContent = `${error.message}。离线时仍会保存在本机，恢复网络后可再次同步。`;
    }
  }

  function scheduleCloudSync() {
    if (!state.syncConfig) return;
    window.clearTimeout(state.syncTimer);
    state.syncTimer = window.setTimeout(syncCloud, 700);
  }

  function setDefaultFormValues() {
    els.eventId.value = "";
    els.eventDate.value = state.selectedDate;
    els.startTime.value = "09:00";
    els.endTime.value = "10:00";
    els.eventType.value = "工作";
    els.customType.value = "";
    els.customTypeRow.classList.add("hidden");
    els.eventTitle.value = "";
    els.eventNote.value = "";
    els.formTitle.textContent = "新增日程";
    els.submitButton.textContent = "保存日程";
    els.formError.textContent = "";
  }

  function populateTypes() {
    els.eventType.innerHTML = "";
    core.DEFAULT_TYPES.forEach((type) => {
      const option = document.createElement("option");
      option.value = type.name;
      option.textContent = type.name;
      els.eventType.appendChild(option);
    });
    const custom = document.createElement("option");
    custom.value = "__custom";
    custom.textContent = "自定义";
    els.eventType.appendChild(custom);
  }

  function getSelectedType() {
    if (els.eventType.value === "__custom") {
      return els.customType.value.trim();
    }
    return els.eventType.value;
  }

  function getEventsByDate(date) {
    return core.sortEvents(state.events.filter((event) => event.date === date));
  }

  function getMonthEvents(date) {
    const start = core.formatDate(new Date(date.getFullYear(), date.getMonth(), 1));
    const end = core.formatDate(new Date(date.getFullYear(), date.getMonth() + 1, 0));
    return core.filterEventsByRange(state.events, start, end);
  }

  function renderCalendar() {
    const year = state.currentMonth.getFullYear();
    const month = state.currentMonth.getMonth();
    const today = core.formatDate(new Date());
    const monthEvents = getMonthEvents(state.currentMonth);
    const eventsByDate = monthEvents.reduce((map, event) => {
      if (!map[event.date]) map[event.date] = [];
      map[event.date].push(event);
      return map;
    }, {});

    els.monthLabel.textContent = `${year}年${month + 1}月`;
    els.calendarGrid.innerHTML = "";

    core.buildMonthMatrix(year, month).forEach((day) => {
      const button = document.createElement("button");
      const dayEvents = eventsByDate[day.date] || [];
      const minutes = dayEvents.reduce((sum, event) => sum + (event.minutes || core.minutesBetween(event.startTime, event.endTime)), 0);
      button.type = "button";
      button.className = "day-cell";
      if (day.isHoliday) button.classList.add("holiday");
      if (!day.isCurrentMonth) button.classList.add("outside");
      if (day.date === today) button.classList.add("today");
      if (day.date === state.selectedDate) button.classList.add("selected");
      button.dataset.date = day.date;
      button.innerHTML = `
        <div class="day-top">
          <span class="day-number">${day.day}</span>
          <span class="day-total">${minutes ? core.formatMinutes(minutes) : ""}</span>
        </div>
      `;

      dayEvents.slice(0, 3).forEach((event) => {
        const chip = document.createElement("span");
        chip.className = "event-chip";
        chip.style.borderLeftColor = core.getTypeColor(event.type);
        chip.textContent = `${event.startTime} ${event.title}`;
        button.appendChild(chip);
      });

      if (dayEvents.length > 3) {
        const more = document.createElement("div");
        more.className = "more-chip";
        more.textContent = `+${dayEvents.length - 3} 项`;
        button.appendChild(more);
      }

      els.calendarGrid.appendChild(button);
    });
  }

  function renderAgenda() {
    const events = getEventsByDate(state.selectedDate);
    const selected = core.parseDate(state.selectedDate);
    els.selectedDayLabel.textContent = `${selected.getMonth() + 1}月${selected.getDate()}日`;
    els.dayAgendaList.innerHTML = "";

    if (!events.length) {
    const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "当天暂无日程";
      els.dayAgendaList.appendChild(empty);
      return;
    }

    events.forEach((event) => {
      const fragment = els.agendaItemTemplate.content.cloneNode(true);
      const item = fragment.querySelector(".agenda-item");
      const color = fragment.querySelector(".agenda-color");
      const title = fragment.querySelector(".agenda-title");
      const meta = fragment.querySelector(".agenda-meta");
      color.style.background = core.getTypeColor(event.type);
      title.textContent = event.title;
      meta.textContent = `${event.startTime}-${event.endTime} · ${event.type} · ${core.formatMinutes(event.minutes)}`;
      item.dataset.id = event.id;
      fragment.querySelector(".edit-event").addEventListener("click", () => editEvent(event.id));
      fragment.querySelector(".delete-event").addEventListener("click", () => deleteEvent(event.id));
      els.dayAgendaList.appendChild(fragment);
    });
  }

  function renderStats() {
    const result = core.aggregateByType(state.events, state.statsMode, els.statsAnchor.value || state.selectedDate);
    const maxMinutes = result.rows.reduce((max, row) => Math.max(max, row.minutes), 0);

    els.periodLabel.textContent = result.range.label;
    els.totalHours.textContent = core.formatMinutes(result.totalMinutes);
    els.eventCount.textContent = String(result.events.length);
    els.typeCount.textContent = String(result.rows.length);
    els.chartArea.innerHTML = "";
    els.statsEmpty.classList.toggle("hidden", result.rows.length > 0);

    result.rows.forEach((row) => {
      const percent = maxMinutes ? Math.max(3, Math.round((row.minutes / maxMinutes) * 100)) : 0;
      const bar = document.createElement("div");
      const label = document.createElement("div");
      const dot = document.createElement("span");
      const labelText = document.createElement("span");
      const track = document.createElement("div");
      const fill = document.createElement("div");
      const value = document.createElement("div");

      bar.className = "bar-row";
      label.className = "bar-label";
      dot.className = "dot";
      track.className = "bar-track";
      fill.className = "bar-fill";
      value.className = "bar-value";

      labelText.textContent = row.type;
      value.textContent = core.formatMinutes(row.minutes);
      dot.style.background = row.color;
      fill.style.background = row.color;
      fill.style.width = `${percent}%`;

      label.append(dot, labelText);
      track.appendChild(fill);
      bar.append(label, track, value);
      els.chartArea.appendChild(bar);
    });

    els.modeButtons.forEach((button) => {
      button.classList.toggle("active", button.dataset.mode === state.statsMode);
    });
  }

  function renderAll() {
    els.todayLabel.textContent = `今天 ${core.formatDate(new Date())}`;
    renderCalendar();
    renderAgenda();
    renderStats();
  }

  function selectDate(date) {
    state.selectedDate = date;
    const parsed = core.parseDate(date);
    state.currentMonth = new Date(parsed.getFullYear(), parsed.getMonth(), 1);
    els.eventDate.value = date;
    els.statsAnchor.value = date;
    renderAll();
  }

  function upsertEvent(event) {
    const index = state.events.findIndex((item) => item.id === event.id);
    if (index >= 0) {
      state.events[index] = event;
    } else {
      state.events.push(event);
    }
    state.events = core.sortEvents(state.events);
    saveEvents();
  }

  function handleSubmit(event) {
    event.preventDefault();
    const input = {
      id: els.eventId.value,
      date: els.eventDate.value,
      startTime: els.startTime.value,
      endTime: els.endTime.value,
      type: getSelectedType(),
      title: els.eventTitle.value,
      note: els.eventNote.value,
    };
    const errors = core.validateEventInput(input);
    if (errors.length) {
      els.formError.textContent = errors[0];
      return;
    }

    const normalized = core.normalizeEvent(input);
    upsertEvent(normalized);
    state.selectedDate = normalized.date;
    const parsed = core.parseDate(normalized.date);
    state.currentMonth = new Date(parsed.getFullYear(), parsed.getMonth(), 1);
    els.statsAnchor.value = normalized.date;
    setDefaultFormValues();
    renderAll();
  }

  function editEvent(id) {
    const event = state.events.find((item) => item.id === id);
    if (!event) return;
    els.eventId.value = event.id;
    els.eventDate.value = event.date;
    els.startTime.value = event.startTime;
    els.endTime.value = event.endTime;
    els.eventTitle.value = event.title;
    els.eventNote.value = event.note || "";
    const knownType = core.DEFAULT_TYPES.some((item) => item.name === event.type);
    els.eventType.value = knownType ? event.type : "__custom";
    els.customTypeRow.classList.toggle("hidden", knownType);
    els.customType.value = knownType ? "" : event.type;
    els.formTitle.textContent = "编辑日程";
    els.submitButton.textContent = "更新日程";
    els.formError.textContent = "";
  }

  function deleteEvent(id) {
    state.events = state.events.filter((event) => event.id !== id);
    saveEvents();
    renderAll();
  }

  function changeMonth(offset) {
    state.currentMonth = new Date(state.currentMonth.getFullYear(), state.currentMonth.getMonth() + offset, 1);
    renderCalendar();
  }

  function bindEvents() {
    els.calendarGrid.addEventListener("click", (event) => {
      const dayCell = event.target.closest(".day-cell");
      if (dayCell) selectDate(dayCell.dataset.date);
    });

    els.prevMonth.addEventListener("click", () => changeMonth(-1));
    els.nextMonth.addEventListener("click", () => changeMonth(1));
    els.jumpToday.addEventListener("click", () => selectDate(core.formatDate(new Date())));
    els.resetForm.addEventListener("click", setDefaultFormValues);
    els.scheduleForm.addEventListener("submit", handleSubmit);

    els.eventType.addEventListener("change", () => {
      els.customTypeRow.classList.toggle("hidden", els.eventType.value !== "__custom");
    });

    els.modeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.statsMode = button.dataset.mode;
        renderStats();
      });
    });

    els.statsAnchor.addEventListener("change", renderStats);
    els.syncSaveConfig.addEventListener("click", saveSyncConfig);
    els.syncNow.addEventListener("click", syncCloud);
    els.installApp.addEventListener("click", async () => {
      if (!state.installPrompt) return;
      state.installPrompt.prompt();
      await state.installPrompt.userChoice;
      state.installPrompt = null;
      els.installApp.classList.add("hidden");
    });
    els.eventDate.addEventListener("change", () => {
      if (core.parseDate(els.eventDate.value)) {
        state.selectedDate = els.eventDate.value;
        const parsed = core.parseDate(els.eventDate.value);
        state.currentMonth = new Date(parsed.getFullYear(), parsed.getMonth(), 1);
        els.statsAnchor.value = els.eventDate.value;
        renderAll();
      }
    });
  }

  function bootstrap() {
    queryElements();
    populateTypes();
    loadEvents();
    loadSyncConfig();
    hydrateSyncForm();
    state.currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    els.statsAnchor.value = state.selectedDate;
    setDefaultFormValues();
    bindEvents();
    renderAll();
    syncCloud();
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installPrompt = event;
    if (els.installApp) els.installApp.classList.remove("hidden");
  });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
