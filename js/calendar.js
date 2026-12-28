import { getHabits } from "./habits.js";
import { getDailyLogsForDate, setDailyLog } from "./logs.js";
import { getSettings, getAllRecords } from "./database.js";

const calendarRoot = document.querySelector("#year-calendar");
const yearLabel = document.querySelector("#calendar-year");
const dayPanel = document.querySelector("#day-habits-panel");
const weekdayNames = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];

// مسار مستقل لكل شهر؛ استبدلي كل مسار بصورة الفصل/الموسم المناسبة لاحقًا.
const monthImageSources = [
  "قيد العمل.jpeg", // يناير
  "قيد العمل.jpeg", // فبراير
  "قيد العمل.jpeg", // مارس
  "قيد العمل.jpeg", // أبريل
  "قيد العمل.jpeg", // مايو
  "قيد العمل.jpeg", // يونيو
  "قيد العمل.jpeg", // يوليو
  "قيد العمل.jpeg", // أغسطس
  "قيد العمل.jpeg", // سبتمبر
  "قيد العمل.jpeg", // أكتوبر
  "قيد العمل.jpeg", // نوفمبر
  "قيد العمل.jpeg", // ديسمبر
];

function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function logicalDateKey(date, endTime) {
  const [hour, minute] = String(endTime || "00:00").split(":").map(Number);
  const boundary = (hour || 0) * 60 + (minute || 0);
  if (date.getHours() * 60 + date.getMinutes() < boundary) {
    return dateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1));
  }
  return dateKey(date);
}

function formatArabicDate(key) {
  return new Intl.DateTimeFormat("ar", { weekday: "long", year: "numeric", month: "long", day: "numeric" })
    .format(new Date(`${key}T00:00:00`));
}

function makeDayCell(date, habits, completedIds, selectedDate, maxDate) {
  const key = dateKey(date);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "calendar-day";
  button.dataset.date = key;
  button.disabled = key > maxDate;
  if (key === selectedDate) button.classList.add("is-selected");
  if (key === maxDate) button.classList.add("is-today");
  if (completedIds.size > 0) button.classList.add("has-completions");
  if (habits.length > 0 && completedIds.size === habits.length) button.classList.add("is-fully-completed");

  const number = document.createElement("span");
  number.className = "day-number";
  number.textContent = String(date.getDate());
  button.append(number);

  const dots = document.createElement("span");
  dots.className = "day-dots";
  dots.setAttribute("aria-hidden", "true");
  for (const habit of habits) {
    const dot = document.createElement("i");
    dot.className = completedIds.has(habit.id) ? "habit-dot is-done" : "habit-dot";
    dot.style.setProperty("--habit-color", habit.color || "#78936f");
    dots.append(dot);
  }
  button.append(dots);
  const completionState = habits.length > 0 && completedIds.size === habits.length ? "، جميع العادات منجزة" : completedIds.size > 0 ? "، إنجازات مسجلة" : "، لا توجد إنجازات مسجلة";
  button.setAttribute("aria-label", `${formatArabicDate(key)}، ${completedIds.size} من ${habits.length} عادات منجزة${completionState}`);
  return button;
}

async function openDayPanel(date, habits, maxDate) {
  const [logs] = await Promise.all([getDailyLogsForDate(date)]);
  const completed = new Set(logs.map(log => log.habitId));
  dayPanel.replaceChildren();

  const heading = document.createElement("div");
  heading.className = "day-panel-heading";
  const title = document.createElement("h4");
  title.id = "day-panel-title";
  title.textContent = formatArabicDate(date);
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.setAttribute("aria-label", "إغلاق");
  close.className = "day-panel-close";
  close.addEventListener("click", () => dayPanel.close());
  heading.append(title, close);
  dayPanel.append(heading);

  if (!habits.length) {
    const empty = document.createElement("p");
    empty.className = "settings-help";
    empty.textContent = "أضيفي عادة نشطة لتبدئي تسجيل الإنجازات هنا.";
    dayPanel.append(empty);
  } else {
    const list = document.createElement("div");
    list.className = "day-habit-list";
    for (const habit of habits) {
      const label = document.createElement("label");
      label.className = "day-habit-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = completed.has(habit.id);
      checkbox.disabled = date > maxDate;
      checkbox.addEventListener("change", async () => {
        checkbox.disabled = true;
        try {
          await setDailyLog(habit.id, date, checkbox.checked);
          await renderCalendar(date);
          await openDayPanel(date, habits, maxDate);
          document.dispatchEvent(new CustomEvent("daab:calendar-updated", { detail: { date } }));
        } catch (error) {
          checkbox.checked = !checkbox.checked;
          checkbox.disabled = false;
          const message = document.createElement("p");
          message.className = "status-message is-error";
          message.textContent = error.message || "تعذر تحديث الإنجاز.";
          dayPanel.append(message);
        }
      });
      const swatch = document.createElement("span");
      swatch.className = "day-habit-color";
      swatch.style.backgroundColor = habit.color || "#78936f";
      const name = document.createElement("span");
      name.textContent = habit.title;
      label.append(checkbox, swatch, name);
      list.append(label);
    }
    dayPanel.append(list);
  }
  if (!dayPanel.open) dayPanel.showModal();
}

async function renderCalendar(selectedDate = null) {
  const [habits, settings] = await Promise.all([
    getHabits({ status: "active" }),
    getSettings()
  ]);
  const now = new Date();
  const maxDate = logicalDateKey(now, settings?.dayEndTime || "00:00");
  const year = Number(maxDate.slice(0, 4));
  const currentMonth = Number(maxDate.slice(5, 7)) - 1;
  const quarterStartMonth = Math.floor(currentMonth / 3) * 3;
  const quarterNames = ["الأول", "الثاني", "الثالث", "الرابع"];
  const quarterNumber = Math.floor(currentMonth / 3);
  yearLabel.textContent = `الربع ${quarterNames[quarterNumber]} · ${year}`;
  calendarRoot.replaceChildren();

  const logsByDate = new Map();
  const first = new Date(year, 0, 1);
  const last = new Date(year, 11, 31);
  const allDates = [];
  for (let cursor = new Date(first); cursor <= last; cursor.setDate(cursor.getDate() + 1)) {
    allDates.push(dateKey(cursor));
  }
  const allLogs = await getAllRecords("dailyLogs");
  for (const log of allLogs) {
    if (log.date >= `${year}-01-01` && log.date <= `${year}-12-31`) {
      if (!logsByDate.has(log.date)) logsByDate.set(log.date, new Set());
      logsByDate.get(log.date).add(log.habitId);
    }
  }

  // اعرض أشهر الربع الحالي التي بدأت فقط، بترتيب يجعل الشهر الحالي أقصى اليمين.
  for (let month = currentMonth; month >= quarterStartMonth; month--) {
    const card = document.createElement("section");
    card.className = "month-card";
    card.dataset.month = String(month + 1).padStart(2, "0");

    const monthArtwork = document.createElement("div");
    monthArtwork.className = "month-artwork";
    const monthImage = document.createElement("img");
    monthImage.className = "image-placeholder month-image";
    monthImage.src = monthImageSources[month];
    monthImage.alt = `صورة شهر ${new Intl.DateTimeFormat("ar", { month: "long" }).format(new Date(year, month, 1))}`;
    monthImage.loading = "lazy";
    monthImage.decoding = "async";

    const title = document.createElement("h4");
    title.textContent = new Intl.DateTimeFormat("ar", { month: "long" }).format(new Date(year, month, 1));
    monthArtwork.append(monthImage, title);
    card.append(monthArtwork);

    const weekdays = document.createElement("div");
    weekdays.className = "month-weekdays";
    for (const day of weekdayNames) {
      const label = document.createElement("span");
      label.textContent = day;
      label.title = day;
      weekdays.append(label);
    }
    card.append(weekdays);

    const grid = document.createElement("div");
    grid.className = "month-days";
    const firstWeekday = new Date(year, month, 1).getDay();
    for (let blank = 0; blank < firstWeekday; blank++) {
      const empty = document.createElement("span");
      empty.className = "calendar-empty";
      grid.append(empty);
    }
    const count = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= count; day++) {
      const date = dateKey(new Date(year, month, day));
      grid.append(makeDayCell(new Date(year, month, day), habits, logsByDate.get(date) || new Set(), selectedDate, maxDate));
    }
    card.append(grid);
    calendarRoot.append(card);
  }
}

dayPanel.addEventListener("click", event => {
  if (event.target === dayPanel) dayPanel.close();
});

calendarRoot.addEventListener("click", async event => {
  const day = event.target.closest("button[data-date]");
  if (!day || day.disabled) return;
  const [habits, settings] = await Promise.all([getHabits({ status: "active" }), getSettings()]);
  const maxDate = logicalDateKey(new Date(), settings?.dayEndTime || "00:00");
  await openDayPanel(day.dataset.date, habits, maxDate);
  await renderCalendar(day.dataset.date);
  document.dispatchEvent(new CustomEvent("daab:calendar-updated", { detail: { date: day.dataset.date } }));
});


await renderCalendar();
