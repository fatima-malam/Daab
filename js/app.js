import { DB_NAME, initializeDatabase, getSettings, saveSettings, getAllRecords, getRecordsByIndex } from "./database.js";
import { createBackup, restoreBackup } from "./backup.js";
import { evaluateClosedMonths } from "./monthly.js";
import { getDailyLogsForDate, getDailyLog, setDailyLog } from "./logs.js";
import { getStepsForHabit, createInitialStep, addNextStep, updateStep } from "./steps.js";
import {
  createHabit,
  getHabits,
  updateHabit,
  archiveHabit,
  restoreHabit,
  deleteHabitPermanently,
} from "./habits.js";

const statusElement = document.querySelector("#status");
const habitList = document.querySelector("#habit-list");
const capacitySummary = document.querySelector("#capacity-summary");
const capacityFill = document.querySelector("#capacity-fill");
const formPanel = document.querySelector("#habit-form-panel");
const habitForm = document.querySelector("#habit-form");
const formTitle = document.querySelector("#form-title");
const titleInput = document.querySelector("#habit-title");
const colorInput = document.querySelector("#habit-color");
const iconInput = document.querySelector("#habit-icon");
const saveButton = document.querySelector("#save-habit-button");
const addButton = document.querySelector("#add-habit-button");
const activeTab = document.querySelector("#active-tab");
const archivedTab = document.querySelector("#archived-tab");

let currentView = "active";
let editingHabitId = null;
let selectedDate = localDateKey();

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function logicalDateKey(date, dayEndTime) {
  const [endHour, endMinute] = String(dayEndTime || "00:00").split(":").map(Number);
  const boundaryMinutes = (endHour || 0) * 60 + (endMinute || 0);
  const currentMinutes = date.getHours() * 60 + date.getMinutes();
  const logicalDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (currentMinutes < boundaryMinutes) logicalDate.setDate(logicalDate.getDate() - 1);
  return localDateKey(logicalDate);
}

function showStatus(message = "", isError = false) {
  statusElement.textContent = message;
  statusElement.classList.toggle("is-error", isError);
}

function makeButton(label, action, className = "small-button") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.dataset.action = action;
  return button;
}

function formatDate(dateString) {
  if (!dateString) return "";
  const date = new Date(`${dateString}T00:00:00`);
  return new Intl.DateTimeFormat("ar", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

async function renderHabit(habit, completed) {
  const card = document.createElement("article");
  card.className = "habit-card";
  card.dataset.habitId = habit.id;
  card.style.setProperty("--habit-color", habit.color || "#78936f");

  const steps = await getStepsForHabit(habit.id);
  const results = await getRecordsByIndex("monthlyResults", "by-habit", habit.id);
  const dailyLogs = await getRecordsByIndex("dailyLogs", "by-habit", habit.id);
  const settings = await getSettings();
  const requiredDays = Number(settings?.requiredDays ?? 28);
  const monthPrefix = selectedDate.slice(0, 7);
  const completedDays = dailyLogs.filter((log) => log.date.startsWith(`${monthPrefix}-`) && log.date <= selectedDate).length;
  const progressPercent = Math.min(100, Math.round((completedDays / Math.max(1, requiredDays)) * 100));
  const usedCycleIds = new Set(steps.map((step) => step.cycleId).filter(Boolean));
  const hasUnusedPassedCycle = results.some(
    (result) => result.passed && !usedCycleIds.has(result.cycleId),
  );
  const currentStep = steps.find((step) => step.isCurrent);
  const isEstablishing = habit.status === "active" && selectedDate < habit.evaluationStartsOn;

  const layout = document.createElement("div");
  layout.className = "habit-card-layout";

  const info = document.createElement("div");
  info.className = "habit-card-info";
  const heading = document.createElement("div");
  heading.className = "habit-title-row";
  if (habit.icon) {
    const icon = document.createElement("span");
    icon.className = "habit-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = habit.icon;
    heading.append(icon);
  }
  const title = document.createElement("h3");
  title.textContent = habit.title;
  heading.append(title);
  info.append(heading);

  const current = document.createElement("p");
  current.className = "habit-current-step";
  if (currentStep) {
    current.textContent = `الخطوة الحالية: ${currentStep.title}`;
  } else if (habit.status === "active") {
    current.textContent = "الخطوة الحالية: متابعة العادة مباشرة";
  } else {
    current.textContent = "لا توجد خطوة حالية";
  }
  info.append(current);

  const meta = document.createElement("p");
  meta.className = "habit-meta";
  meta.textContent = habit.status === "archived"
    ? `مؤرشفة في ${new Intl.DateTimeFormat("ar", { dateStyle: "medium" }).format(new Date(habit.archivedAt))}`
    : `بدأت في ${formatDate(habit.startedOn)}`;
  info.append(meta);

  const progress = document.createElement("div");
  progress.className = completed ? "habit-check-area is-completed" : "habit-check-area";
  if (habit.status === "active") {
    const logButton = document.createElement("button");
    logButton.type = "button";
    logButton.className = completed ? "habit-check is-completed" : "habit-check";
    logButton.dataset.action = "toggle-log";
    logButton.setAttribute("aria-pressed", String(completed));
    logButton.setAttribute("aria-label", completed ? "إلغاء إنجاز العادة لهذا اليوم" : "تسجيل إنجاز العادة لهذا اليوم");
    logButton.title = completed ? "تم الإنجاز اليوم — اضغطي للإلغاء" : "تسجيل إنجاز اليوم";
    logButton.style.setProperty("--progress", `${progressPercent}%`);
    logButton.innerHTML = `<span class="habit-progress-percent">${progressPercent}%</span>`;
    progress.append(logButton);
    const days = document.createElement("span");
    days.className = "habit-progress-days";
    days.textContent = `${completedDays} من ${requiredDays} يوم`;
    progress.append(days);
    if (isEstablishing) {
      const stage = document.createElement("span");
      stage.className = "habit-stage-label";
      stage.textContent = "مرحلة التأسيس";
      progress.append(stage);
    }
  } else {
    const archivedLabel = document.createElement("span");
    archivedLabel.className = "habit-stage-label";
    archivedLabel.textContent = "مؤرشفة";
    progress.append(archivedLabel);
  }

  const menu = document.createElement("details");
  menu.className = "habit-menu";
  const menuToggle = document.createElement("summary");
  menuToggle.setAttribute("aria-label", "إجراءات العادة");
  menuToggle.title = "إجراءات العادة";
  menuToggle.textContent = "⋯";
  menu.append(menuToggle);
  const menuItems = document.createElement("div");
  menuItems.className = "habit-menu-items";
  if (habit.status === "active") {
    menuItems.append(makeButton("تعديل", "edit", "habit-menu-item"));
    menuItems.append(makeButton("أرشفة", "archive", "habit-menu-item"));
  } else {
    menuItems.append(makeButton("استعادة", "restore", "habit-menu-item"));
  }
  menuItems.append(makeButton("حذف نهائي", "delete", "habit-menu-item danger"));
  menu.append(menuItems);

  const expandable = document.createElement("details");
  expandable.className = "habit-expand";
  const expandToggle = document.createElement("summary");
  expandToggle.setAttribute("aria-label", "عرض تفاصيل الخطوات");
  expandToggle.title = "عرض تفاصيل الخطوات";
  expandToggle.textContent = "⌄";
  expandable.append(expandToggle);

  const stepSection = document.createElement("section");
  stepSection.className = "habit-steps";
  if (!steps.length) {
    const emptySteps = document.createElement("p");
    emptySteps.className = "steps-empty";
    emptySteps.textContent = "لم تُحدّد خطوة بعد. يمكنك متابعة العادة مباشرة أو إضافة خطوة اختيارية.";
    stepSection.append(emptySteps);
  } else {
    const stepList = document.createElement("ol");
    stepList.className = "steps-list";
    for (const step of steps) {
      const item = document.createElement("li");
      item.className = step.isCurrent ? "step-item is-current" : "step-item";
      const stepTitle = document.createElement("span");
      stepTitle.textContent = step.title;
      item.append(stepTitle);
      if (step.isCurrent) {
        const currentLabel = document.createElement("strong");
        currentLabel.className = "current-step-label";
        currentLabel.textContent = "الحالية";
        item.append(currentLabel);
      }
      const editStepButton = makeButton("تعديل", "edit-step");
      editStepButton.dataset.stepId = step.id;
      item.append(editStepButton);
      stepList.append(item);
    }
    stepSection.append(stepList);
  }

  const stepActions = document.createElement("div");
  stepActions.className = "step-actions";
  if (!steps.length && habit.status === "active") {
    stepActions.append(makeButton("إضافة الخطوة الأولى", "add-first-step"));
  } else if (steps.length && hasUnusedPassedCycle && habit.status === "active") {
    stepActions.append(makeButton("إضافة خطوة تالية", "add-next-step"));
  }
  if (stepActions.childElementCount) stepSection.append(stepActions);
  expandable.append(stepSection);

  const controls = document.createElement("div");
  controls.className = "habit-card-controls";
  controls.append(menu);

  const top = document.createElement("div");
  top.className = "habit-card-top";
  info.append(expandable);
  top.append(progress, info, controls);
  layout.append(top);
  card.append(layout);
  return card;
}

async function renderCapacity() {
  const [settings, activeHabits] = await Promise.all([
    getSettings(),
    getHabits({ status: "active" }),
  ]);
  const capacity = Number(settings?.capacity ?? 1);
  const used = activeHabits.length;
  const available = Math.max(0, capacity - used);

  capacitySummary.textContent = `${used} من ${capacity} عادات مستخدمة · ${available} متاحة`;
  capacityFill.style.width = `${capacity ? Math.min(100, (used / capacity) * 100) : 0}%`;
}

async function renderMonthlyHistory() {
  const historyList = document.querySelector("#monthly-history-list");
  historyList.replaceChildren();

  try {
    const [cycles, results, habits] = await Promise.all([
      getAllRecords("monthlyCycles"),
      getAllRecords("monthlyResults"),
      getHabits({ status: "all" }),
    ]);

    if (!cycles.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const message = document.createElement("p");
      message.textContent = "لم يُجرَ أي تقييم شهري بعد. سيظهر أول تقييم هنا بعد إغلاق أول شهر مؤهل.";
      empty.append(message);
      historyList.append(empty);
      return;
    }

    const habitsById = new Map(habits.map((habit) => [habit.id, habit]));
    cycles.sort((a, b) => b.year - a.year || b.month - a.month);

    for (const cycle of cycles) {
      const card = document.createElement("article");
      card.className = "history-card";

      const heading = document.createElement("div");
      heading.className = "history-card-heading";

      const title = document.createElement("h3");
      title.textContent = new Intl.DateTimeFormat("ar", {
        year: "numeric",
        month: "long",
      }).format(new Date(cycle.year, cycle.month - 1, 1));

      const outcome = document.createElement("span");
      outcome.className = cycle.allPassed ? "history-outcome is-passed" : "history-outcome";
      outcome.textContent = cycle.allPassed ? "اجتازت العادات التقييم" : "لم تجتز جميع العادات التقييم";
      heading.append(title, outcome);
      card.append(heading);

      const capacity = document.createElement("p");
      capacity.className = "history-capacity";
      capacity.textContent = cycle.capacityAfter > cycle.capacityBefore
        ? `زادت السعة من ${cycle.capacityBefore} إلى ${cycle.capacityAfter} عادات.`
        : `لم تتغير السعة: ${cycle.capacityAfter} عادات.`;
      card.append(capacity);

      const cycleResults = results
        .filter((result) => result.cycleId === cycle.id)
        .sort((a, b) => {
          const nameA = habitsById.get(a.habitId)?.title ?? "";
          const nameB = habitsById.get(b.habitId)?.title ?? "";
          return nameA.localeCompare(nameB, "ar");
        });

      if (cycleResults.length) {
        const list = document.createElement("ul");
        list.className = "history-results";

        for (const result of cycleResults) {
          const item = document.createElement("li");
          item.className = "history-result";

          const heading = document.createElement("div");
          heading.className = "history-result-heading";

          const habitName = document.createElement("span");
          habitName.className = "history-result-name";
          habitName.textContent = habitsById.get(result.habitId)?.title ?? "عادة محذوفة";

          const status = document.createElement("strong");
          status.className = result.passed ? "is-passed" : "is-not-passed";
          status.textContent = result.passed ? "اجتازت" : "لم تجتز";
          heading.append(habitName, status);

          const details = document.createElement("span");
          details.className = "history-result-details";
          details.textContent = `${result.completedDays} من ${result.requiredDays} يومًا`;

          const progress = document.createElement("div");
          progress.className = "history-result-track";
          progress.setAttribute("aria-hidden", "true");
          const progressFill = document.createElement("span");
          const percentage = Math.min(
            100,
            Math.round((result.completedDays / Math.max(1, result.requiredDays)) * 100),
          );
          progressFill.style.width = `${percentage}%`;
          progress.classList.toggle("is-passed", result.passed);
          progress.append(progressFill);

          item.append(heading, details, progress);
          list.append(item);
        }

        card.append(list);
      } else {
        const noResults = document.createElement("p");
        noResults.className = "history-capacity";
        noResults.textContent = "لا توجد نتائج عادات محفوظة لهذا الشهر.";
        card.append(noResults);
      }

      historyList.append(card);
    }
  } catch (error) {
    const message = document.createElement("p");
    message.className = "status-message is-error";
    message.textContent = error.message || "تعذر تحميل سجل التقييمات.";
    historyList.append(message);
  }
}

async function renderHabits() {
  habitList.replaceChildren();

  try {
    const habits = await getHabits({ status: currentView });
    const dayLogs = await getDailyLogsForDate(selectedDate);
    const completedHabitIds = new Set(dayLogs.map((log) => log.habitId));
    if (!habits.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const message = document.createElement("p");
      message.textContent =
        currentView === "active"
          ? "لا توجد عادات نشطة بعد. يمكنك إضافة عادتك الأولى."
          : "لا توجد عادات في الأرشيف.";
      empty.append(message);
      habitList.append(empty);
    } else {
      for (const habit of habits) {
        habitList.append(await renderHabit(habit, completedHabitIds.has(habit.id)));
      }
    }
    await renderCapacity();
  } catch (error) {
    showStatus(error.message || "تعذر تحميل العادات.", true);
  }
}

function openForm(habit = null) {
  editingHabitId = habit?.id ?? null;
  formTitle.textContent = habit ? "تعديل العادة" : "عادة جديدة";
  saveButton.textContent = habit ? "حفظ التعديلات" : "حفظ العادة";
  titleInput.value = habit?.title ?? "";
  colorInput.value = habit?.color ?? "#78936f";
  iconInput.value = habit?.icon ?? "";
  formPanel.hidden = false;
  titleInput.focus();
  formPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function closeForm() {
  formPanel.hidden = true;
  habitForm.reset();
  editingHabitId = null;
}

async function handleAddHabitClick() {
  addButton.disabled = true;

  try {
    const [settings, activeHabits] = await Promise.all([
      getSettings(),
      getHabits({ status: "active" }),
    ]);
    const capacity = Number(settings?.capacity ?? 1);

    if (activeHabits.length >= capacity) {
      closeForm();
      showStatus("وصلتِ إلى الحد الأقصى للعادات النشطة. أنجزي عاداتك الحالية لزيادة السعة.", true);
      await renderCapacity();
      return;
    }

    showStatus();
    openForm();
  } catch (error) {
    showStatus(error.message || "تعذر التحقق من السعة المتاحة.", true);
  } finally {
    addButton.disabled = false;
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();
  saveButton.disabled = true;

  try {
    const data = {
      title: titleInput.value,
      color: colorInput.value,
      icon: iconInput.value.trim(),
    };

    if (editingHabitId) {
      await updateHabit(editingHabitId, data);
      showStatus("تم تحديث العادة.");
    } else {
      await createHabit(data);
      showStatus("أُضيفت العادة بنجاح.");
    }

    closeForm();
    await renderHabits();
    await renderMonthlyHistory();
  } catch (error) {
    showStatus(error.message || "تعذر حفظ العادة.", true);
  } finally {
    saveButton.disabled = false;
  }
}

async function handleHabitAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const card = button.closest("[data-habit-id]");
  const habitId = card?.dataset.habitId;
  if (!habitId) return;

  button.disabled = true;

  try {
    switch (button.dataset.action) {
      case "add-first-step":
      case "add-next-step": {
        const title = window.prompt(
          button.dataset.action === "add-first-step" ? "اكتبي الخطوة الأولى:" : "اكتبي الخطوة التالية:",
        );
        if (title === null) break;
        if (button.dataset.action === "add-first-step") {
          await createInitialStep(habitId, title);
          showStatus("أُضيفت الخطوة الأولى.");
        } else {
          await addNextStep(habitId, title);
          showStatus("أُضيفت الخطوة التالية وأصبحت هي الحالية.");
        }
        await renderHabits();
        break;
      }
      case "edit-step": {
        const stepId = button.dataset.stepId;
        const steps = await getStepsForHabit(habitId);
        const step = steps.find((item) => item.id === stepId);
        if (!step) throw new Error("لم نعثر على هذه الخطوة.");
        const title = window.prompt("عدّلي نص الخطوة:", step.title);
        if (title === null) break;
        await updateStep(stepId, title);
        showStatus("تم تحديث نص الخطوة مع الاحتفاظ بتاريخ إنشائها.");
        await renderHabits();
        break;
      }
      case "toggle-log": {
        const settings = await getSettings();
        const latestAllowedDate = logicalDateKey(new Date(), settings?.dayEndTime || "00:00");
        if (selectedDate > latestAllowedDate) {
          throw new Error("لا يمكن تسجيل إنجاز ليوم لم يحن بعد. يمكنك التسجيل لليوم الحالي أو لأي يوم سابق.");
        }
        const existingLog = await getDailyLog(habitId, selectedDate);
        await setDailyLog(habitId, selectedDate, !existingLog);
        showStatus(existingLog
          ? "تم إلغاء تسجيل إنجاز هذا اليوم."
          : "سُجّل إنجاز العادة لهذا اليوم.");
        await renderHabits();
        break;
      }
      case "edit": {
        const habit = (await getHabits({ status: "active" })).find(
          (item) => item.id === habitId,
        );
        if (habit) openForm(habit);
        break;
      }
      case "archive":
        if (window.confirm("هل تريدين أرشفة هذه العادة؟ سيبقى سجلها محفوظًا.")) {
          await archiveHabit(habitId);
          showStatus("نُقلت العادة إلى الأرشيف.");
          await renderHabits();
        }
        break;
      case "restore":
        await restoreHabit(habitId);
        showStatus("تمت استعادة العادة.");
        await renderHabits();
        break;
      case "delete":
        if (
          window.confirm(
            "حذف نهائي: ستُحذف العادة وكل سجلاتها وخطواتها ونتائجها المرتبطة. لا يمكن التراجع عن ذلك. هل تريدين المتابعة؟",
          )
        ) {
          await deleteHabitPermanently(habitId);
          showStatus("حُذفت العادة وبياناتها نهائيًا.");
          await renderHabits();
          await renderMonthlyHistory();
        }
        break;
    }
  } catch (error) {
    showStatus(error.message || "تعذر تنفيذ العملية.", true);
  } finally {
    button.disabled = false;
  }
}

function switchView(view) {
  currentView = view;
  const active = view === "active";
  activeTab.classList.toggle("is-active", active);
  archivedTab.classList.toggle("is-active", !active);
  activeTab.setAttribute("aria-selected", String(active));
  archivedTab.setAttribute("aria-selected", String(!active));
  addButton.hidden = !active;
  closeForm();
  showStatus();
  renderHabits();
}

const logDateInput = document.querySelector("#log-date");
const dayEndTimeInput = document.querySelector("#day-end-time");
const saveSettingsButton = document.querySelector("#save-settings-button");
const exportBackupButton = document.querySelector("#export-backup-button");
const importBackupButton = document.querySelector("#import-backup-button");
const backupFileInput = document.querySelector("#backup-file-input");

async function loadSettingsIntoForm() {
  const settings = await getSettings();
  dayEndTimeInput.value = settings?.dayEndTime || "00:00";
}

async function handleSaveSettings() {
  saveSettingsButton.disabled = true;
  try {
    const settings = await getSettings();
    await saveSettings({ ...settings, dayEndTime: dayEndTimeInput.value });
    selectedDate = logicalDateKey(new Date(), dayEndTimeInput.value);
    logDateInput.value = selectedDate;
    await updateLogDateLimit();
    document.dispatchEvent(new CustomEvent("daab:calendar-settings-updated"));
    await renderHabits();
    showStatus("تم حفظ الإعدادات وتحديث تاريخ تسجيل الإنجاز.");
  } catch (error) {
    showStatus(error.message || "تعذر حفظ الإعدادات.", true);
  } finally {
    saveSettingsButton.disabled = false;
  }
}

async function handleExportBackup() {
  exportBackupButton.disabled = true;
  try {
    const backup = await createBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `daab-backup-${localDateKey()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showStatus("تم تجهيز ملف النسخة الاحتياطية.");
  } catch (error) {
    showStatus(error.message || "تعذر تصدير النسخة الاحتياطية.", true);
  } finally {
    exportBackupButton.disabled = false;
  }
}

async function handleImportBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  backupFileInput.value = "";
  if (!window.confirm("سيؤدي الاستيراد إلى حذف واستبدال جميع البيانات الحالية في دأب ببيانات الملف. لا يمكن التراجع عن هذه العملية. هل تريدين المتابعة؟")) return;

  importBackupButton.disabled = true;
  try {
    const backup = JSON.parse(await file.text());
    await restoreBackup(backup);
    await loadSettingsIntoForm();
    selectedDate = logicalDateKey(new Date(), dayEndTimeInput.value);
    logDateInput.value = selectedDate;
    currentView = "active";
    activeTab.classList.add("is-active");
    archivedTab.classList.remove("is-active");
    activeTab.setAttribute("aria-selected", "true");
    archivedTab.setAttribute("aria-selected", "false");
    addButton.hidden = false;
    closeForm();
    await renderHabits();
    await renderMonthlyHistory();
    showStatus("تم استيراد النسخة الاحتياطية واستبدال البيانات الحالية.");
  } catch (error) {
    showStatus(error.message || "تعذر استيراد النسخة الاحتياطية. لم تُستبدل البيانات إذا كان الملف غير صالح.", true);
  } finally {
    importBackupButton.disabled = false;
  }
}

logDateInput.value = selectedDate;
async function updateLogDateLimit() {
  const settings = await getSettings();
  logDateInput.max = logicalDateKey(new Date(), settings?.dayEndTime || "00:00");
}
logDateInput.addEventListener("change", async () => {
  if (!logDateInput.value) return;
  await updateLogDateLimit();
  if (logDateInput.value > logDateInput.max) {
    logDateInput.value = selectedDate;
    showStatus("لا يمكن اختيار يوم في المستقبل. التسجيل متاح لليوم الحالي والأيام السابقة فقط.", true);
    return;
  }
  selectedDate = logDateInput.value;
  showStatus();
  renderHabits();
});

saveSettingsButton.addEventListener("click", handleSaveSettings);
exportBackupButton.addEventListener("click", handleExportBackup);
importBackupButton.addEventListener("click", () => backupFileInput.click());
backupFileInput.addEventListener("change", handleImportBackup);

document.addEventListener("daab:calendar-updated", (event) => {
  selectedDate = event.detail.date;
  if (logDateInput) logDateInput.value = selectedDate;
  renderHabits();
});
document.addEventListener("daab:calendar-settings-updated", () => {
  const panel = document.querySelector("#day-habits-panel");
  if (panel) panel.hidden = true;
});

addButton.addEventListener("click", handleAddHabitClick);
document.querySelector("#close-form-button").addEventListener("click", closeForm);
document.querySelector("#cancel-form-button").addEventListener("click", closeForm);
habitForm.addEventListener("submit", handleFormSubmit);
habitList.addEventListener("click", handleHabitAction);
activeTab.addEventListener("click", () => switchView("active"));
archivedTab.addEventListener("click", () => switchView("archived"));

try {
  await initializeDatabase();
  console.info(`Daab database initialized: ${DB_NAME}`);
  const monthlyEvaluation = await evaluateClosedMonths();
  await loadSettingsIntoForm();
  selectedDate = logicalDateKey(new Date(), dayEndTimeInput.value);
  logDateInput.value = selectedDate;
  await updateLogDateLimit();
  await renderHabits();
  await renderMonthlyHistory();
  if (monthlyEvaluation.evaluatedCount > 0) {
    showStatus("اكتمل التقييم الشهري للعادات. يمكنك مراجعة سعتك الحالية.");
  }
} catch (error) {
  showStatus(error.message || "تعذر تهيئة قاعدة البيانات المحلية.", true);
  console.error("Daab initialization error:", error);
}
