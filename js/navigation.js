const pages = {
  calendar: "التقويم",
  habits: "العادات",
  history: "سجل التقييمات",
  settings: "الإعدادات",
};

const nav = document.querySelector(".side-nav");
const views = document.querySelectorAll("[data-view]");

nav.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-page]");
  if (!button || !Object.hasOwn(pages, button.dataset.page)) return;
  const page = button.dataset.page;
  for (const view of views) view.hidden = view.dataset.view !== page;
  for (const item of nav.querySelectorAll("button[data-page]")) {
    if (item === button) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  const form = document.querySelector("#habit-form-panel");
  if (!form.hidden) document.querySelector("#cancel-form-button").click();
  const counter = document.querySelector(".capacity-panel");
  counter.open = false;
  window.scrollTo({ top: 0, behavior: "auto" });
});
