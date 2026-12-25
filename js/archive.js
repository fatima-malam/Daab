import { initializeDatabase, getSettings, getAllRecords } from "./database.js";
import { getHabits } from "./habits.js";

const calendarRoot = document.querySelector("#archive-calendar");
const yearSelect = document.querySelector("#archive-year-select");
const dayPanel = document.querySelector("#archive-day-panel");
const status = document.querySelector("#archive-status");
const weekdayNames = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

function logicalDateKey(date, endTime) {
  const [hour, minute] = String(endTime || "00:00").split(":").map(Number);
  const boundary = (hour || 0) * 60 + (minute || 0);
  if (date.getHours()*60 + date.getMinutes() < boundary) {
    return dateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate()-1));
  }
  return dateKey(date);
}

function formatArabicDate(key) {
  return new Intl.DateTimeFormat("ar", {weekday:"long",year:"numeric",month:"long",day:"numeric"})
    .format(new Date(`${key}T00:00:00`));
}

let habits = [];
let logsByDate = new Map();
let maxDate = "";

function renderDayDetails(key) {
  const completedIds = logsByDate.get(key) || new Set();
  dayPanel.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "day-panel-heading";
  const title = document.createElement("h3");
  title.textContent = formatArabicDate(key);
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.setAttribute("aria-label","إغلاق");
  close.addEventListener("click",()=>{dayPanel.hidden=true;});
  heading.append(title,close);
  dayPanel.append(heading);

  const completedHabits = habits.filter(habit=>completedIds.has(habit.id));
  const pendingHabits = habits.filter(habit=>!completedIds.has(habit.id));
  if (!completedHabits.length) {
    const empty=document.createElement("p");
    empty.className="settings-help";
    empty.textContent="لا توجد إنجازات مسجلة لهذا اليوم.";
    dayPanel.append(empty);
  } else {
    const list=document.createElement("ul");
    list.className="archive-day-results";
    for (const habit of completedHabits) {
      const item=document.createElement("li");
      const dot=document.createElement("i");
      dot.className="habit-dot is-done";
      dot.style.setProperty("--habit-color",habit.color || "#78936f");
      const name=document.createElement("span");
      name.textContent=habit.title;
      item.append(dot,name);
      if (habit.status==="archived") {
        const label=document.createElement("small");
        label.textContent="مؤرشفة";
        item.append(label);
      }
      list.append(item);
    }
    dayPanel.append(list);
  }
  dayPanel.hidden=false;
}

function renderCalendar(year) {
  calendarRoot.replaceChildren();
  const monthNames = new Intl.DateTimeFormat("ar",{month:"long"});
  for (let month=0;month<12;month++) {
    const card=document.createElement("section");
    card.className="month-card";
    const title=document.createElement("h3");
    title.textContent=monthNames.format(new Date(year,month,1));
    card.append(title);
    const weekdays=document.createElement("div");
    weekdays.className="month-weekdays";
    for (const name of weekdayNames) {
      const label=document.createElement("span");
      label.textContent=name;
      weekdays.append(label);
    }
    card.append(weekdays);
    const grid=document.createElement("div");
    grid.className="month-days";
    const offset=new Date(year,month,1).getDay();
    for(let i=0;i<offset;i++){
      const blank=document.createElement("span");
      blank.className="calendar-empty";
      grid.append(blank);
    }
    const count=new Date(year,month+1,0).getDate();
    for(let day=1;day<=count;day++){
      const key=dateKey(new Date(year,month,day));
      const button=document.createElement("button");
      button.type="button";
      button.className="calendar-day";
      button.dataset.date=key;
      button.disabled=key>maxDate;
      if(key===maxDate) button.classList.add("is-today");
      const number=document.createElement("span");
      number.className="day-number";
      number.textContent=String(day);
      button.append(number);
      const dots=document.createElement("span");
      dots.className="day-dots";
      dots.setAttribute("aria-hidden","true");
      const habitsOnDate = habits.filter(habit =>
        (!habit.startedOn || habit.startedOn <= key) &&
        (!habit.archivedAt || habit.archivedAt.slice(0,10) >= key)
      );
      for(const habit of habitsOnDate){
        const dot=document.createElement("i");
        dot.className=(logsByDate.get(key)||new Set()).has(habit.id)?"habit-dot is-done":"habit-dot";
        dot.style.setProperty("--habit-color",habit.color||"#78936f");
        dots.append(dot);
      }
      const completed=(logsByDate.get(key)||new Set()).size;
      button.setAttribute("aria-label",`${formatArabicDate(key)}، ${completed} إنجازات`);
      grid.append(button);
    }
    card.append(grid);
    calendarRoot.append(card);
  }
}

async function loadArchive() {
  status.textContent="";
  calendarRoot.replaceChildren();
  const year=Number(yearSelect.value);
  renderCalendar(year);
  dayPanel.hidden=true;
}

calendarRoot.addEventListener("click",event=>{
  const button=event.target.closest("button[data-date]");
  if(!button || button.disabled) return;
  renderDayDetails(button.dataset.date);
});

yearSelect.addEventListener("change",loadArchive);

try {
  await initializeDatabase();
  const [settings, allHabits, allLogs] = await Promise.all([
    getSettings(), getHabits({status:"all"}), getAllRecords("dailyLogs")
  ]);
  habits=allHabits;
  maxDate=logicalDateKey(new Date(),settings?.dayEndTime||"00:00");
  for(const log of allLogs){
    if(!logsByDate.has(log.date)) logsByDate.set(log.date,new Set());
    logsByDate.get(log.date).add(log.habitId);
  }
  const currentYear=Number(maxDate.slice(0,4));
  const earliestDate=allLogs.reduce((earliest,log)=>log.date<earliest?log.date:earliest,`${currentYear}-01-01`);
  const earliestYear=Math.min(currentYear,Number(earliestDate.slice(0,4)));
  for(let year=currentYear;year>=earliestYear;year--){
    const option=document.createElement("option");
    option.value=String(year);
    option.textContent=String(year);
    yearSelect.append(option);
  }
  yearSelect.value=String(currentYear);
  await loadArchive();
} catch(error) {
  status.textContent=error.message||"تعذر تحميل أرشيف التقويم.";
  status.classList.add("is-error");
  console.error("Daab archive error:",error);
}
