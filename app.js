const queueSvg = document.querySelector("#queueChart");
const dayModeButton = document.querySelector("#dayMode");
const rangeModeButton = document.querySelector("#rangeMode");
const dateTrigger = document.querySelector("#dateTrigger");
const dateTriggerText = document.querySelector("#dateTriggerText");
const datePopover = document.querySelector("#datePopover");
const calendarGrid = document.querySelector("#calendarGrid");
const monthTitle = document.querySelector("#monthTitle");
const quickRanges = document.querySelector("#quickRanges");
const rangeHint = document.querySelector("#rangeHint");
const previousButton = document.querySelector("#previousDate");
const nextButton = document.querySelector("#nextDate");
const ns = "http://www.w3.org/2000/svg";

let queueData = [];
let availableDates = [];
let selectedFrom = null;
let selectedTo = null;
let mode = "day";
let selectingRange = false;
let calendarMonth = null;

// Виды аналитики. На отдельном сайте в навигации показаны только legal и holiday.
const DEPARTMENTS = {
  legal: { eyebrow: "КАБИНЕТ 102/113", title: "Юридическая консультация", service: "по талонам Ю", staffLabel: "Сотрудники", staffCaption: "обслуживали талоны Ю", chartLead: "Среднее ожидание и уникальные талоны 102", bar: "Среднее ожидание, мин", line: "Кол-во уникальных талонов 102" },
  holiday: { eyebrow: "КАБИНЕТ 113/114", title: "Юридическая консультация. НГ", service: "по талонам НГ", staffLabel: "Рабочие места", staffCaption: "обслуживали талоны НГ", chartLead: "Среднее ожидание и уникальные талоны НГ", bar: "Среднее ожидание, мин", line: "Кол-во уникальных талонов НГ" },
  primary: { eyebrow: "КАБИНЕТ 101", title: "Первичный приём", service: "по талонам кабинета 101", staffLabel: "Столы", staffCaption: "обслуживали талоны 101", chartLead: "Среднее ожидание и уникальные талоны кабинета 101", bar: "Среднее ожидание, мин", line: "Кол-во уникальных талонов 101" },
  mfc: { eyebrow: "КАБИНЕТ 112", title: "МФЦ", service: "по талонам МФЦ", staffLabel: "Столы", staffCaption: "обслуживали талоны МФЦ", chartLead: "Среднее ожидание и уникальные талоны МФЦ", bar: "Среднее ожидание, мин", line: "Кол-во уникальных талонов МФЦ" },
  contact: { eyebrow: "ВХОДЯЩИЕ ЗВОНКИ", title: "Контакт-центр", chartLead: "Отработанные звонки и среднее время ожидания ответа оператора", bar: "Среднее время ожидания, сек", line: "Отработано звонков" }
};
const hasDepartment = (key) => Object.prototype.hasOwnProperty.call(DEPARTMENTS, key);
let department = hasDepartment(location.hash.slice(1)) ? location.hash.slice(1) : "legal";

function applyDepartment() {
  const info = DEPARTMENTS[department];
  const contact = department === "contact";
  const byDesk = department === "primary" || department === "mfc";
  const topOnly = department === "holiday";
  document.querySelectorAll("#deptTabs button").forEach((button) => {
    const active = button.dataset.dept === department;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  setText("deptEyebrow", info.eyebrow);
  setText("page-title", info.title);
  document.title = `${info.title} | Электронная очередь ЕЦП`;
  setText("chartLead", info.chartLead);
  setText("legendBar", info.bar);
  setText("legendLine", info.line);
  if (!contact) {
    setText("avgServiceCaption", info.service);
    setText("workplacesLabel", info.staffLabel);
    setText("workplacesCaption", info.staffCaption);
  }
  document.getElementById("metricsSection").hidden = contact;
  document.getElementById("contactMetrics").hidden = !contact;
  // У МФЦ карточки «Столы» нет
  document.getElementById("workplacesCard").hidden = department === "mfc";
  document.getElementById("metricsSection").classList.toggle("has-five", department === "mfc");
  // У МФЦ из аномалий только долгое ожидание
  document.getElementById("longServiceBlock").hidden = department === "mfc";
  document.getElementById("shortServiceBlock").hidden = department === "mfc";
  document.getElementById("longWaitBlock").classList.toggle("only-block", department === "mfc");
  document.getElementById("insightsAside").hidden = contact;
  document.querySelector(".analysis-grid").classList.toggle("chart-only", contact);
  document.getElementById("errorsSection").hidden = department !== "legal";
  document.getElementById("desksSection").hidden = !byDesk;
  document.getElementById("primaryErrorsSection").hidden = department !== "primary";
  // Для талонов НГ выводим только верхнюю аналитику, без ошибок и аномалий.
  document.getElementById("anomalySection").hidden = contact || department === "primary" || topOnly;
  document.querySelectorAll(".staff-head").forEach((head) => { head.hidden = byDesk; });
  document.querySelectorAll(".place-head").forEach((head) => { head.textContent = byDesk ? "Стол" : "Рабочее место"; });
}

function selectDepartment(next) {
  if (next === department || !hasDepartment(next)) return;
  department = next;
  history.replaceState(null, "", next === "legal" ? location.pathname : `#${next}`);
  applyDepartment();
  loadData(selectedFrom, selectedTo);
}

function node(name, attrs = {}, text = "") {
  const element = document.createElementNS(ns, name);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
  if (text) element.textContent = text;
  return element;
}

function setText(id, value) {
  document.querySelector(`#${id}`).textContent = value;
}

function wordForm(value, one, few, many) {
  const mod100 = value % 100;
  const mod10 = value % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function chartFrame(svg, minimumWidth = 650) {
  const box = svg.getBoundingClientRect();
  const width = Math.max(minimumWidth, Math.round(box.width));
  const height = Math.max(270, Math.round(box.height));
  const margin = { top: 30, right: 28, bottom: 42, left: 42 };
  return {
    width,
    height,
    margin,
    plotWidth: width - margin.left - margin.right,
    plotHeight: height - margin.top - margin.bottom
  };
}

function drawGrid(svg, frame, axisMax) {
  const tickStep = Math.max(5, Math.ceil(axisMax / 4 / 5) * 5);
  for (let value = 0; value <= axisMax; value += tickStep) {
    const y = frame.margin.top + frame.plotHeight - (value / axisMax) * frame.plotHeight;
    svg.append(node("line", { x1: frame.margin.left, y1: y, x2: frame.width - frame.margin.right, y2: y, stroke: "#e8eae6", "stroke-width": 1 }));
    svg.append(node("text", { x: frame.margin.left - 10, y: y + 4, fill: "#7b7f80", "font-size": 10, "text-anchor": "end" }, value));
  }
}

function renderQueueChart() {
  if (!queueData.length) return;
  const frame = chartFrame(queueSvg);
  const maxTickets = Math.max(...queueData.map((item) => item.tickets), 1);
  const maxWait = Math.max(...queueData.map((item) => item.wait), 1);
  const axisMax = Math.max(10, Math.ceil(Math.max(maxTickets, maxWait) / 10) * 10);
  const step = frame.plotWidth / queueData.length;
  const barWidth = Math.min(34, step * 0.52);

  queueSvg.replaceChildren();
  queueSvg.setAttribute("viewBox", `0 0 ${frame.width} ${frame.height}`);
  drawGrid(queueSvg, frame, axisMax);

  const points = [];
  queueData.forEach((item, index) => {
    const center = frame.margin.left + step * index + step / 2;
    const barHeight = (item.wait / axisMax) * frame.plotHeight;
    const barY = frame.margin.top + frame.plotHeight - barHeight;
    const lineY = frame.margin.top + frame.plotHeight - (item.tickets / axisMax) * frame.plotHeight;
    const peakWait = Math.max(...queueData.map((row) => row.wait));

    queueSvg.append(node("rect", {
      x: center - barWidth / 2, y: barY, width: barWidth, height: barHeight, rx: 5,
      fill: item.wait === peakWait ? "#455120" : "#aab58a"
    }));
    queueSvg.append(node("text", { x: center - 9, y: barY - 7, fill: "#455120", "font-size": 10, "font-weight": 700, "text-anchor": "middle" }, item.wait));
    queueSvg.append(node("text", { x: center, y: frame.height - 14, fill: "#666b6d", "font-size": 10, "text-anchor": "middle" }, `${item.hour}:00`));
    points.push([center, lineY]);
  });

  drawLine(queueSvg, points, queueData.map((item) => item.tickets), "#dc291a", true);
}

function drawLine(svg, points, values, color, labelAll = false) {
  const peak = Math.max(...values);
  svg.append(node("path", {
    d: points.map((point, index) => `${index ? "L" : "M"}${point[0]},${point[1]}`).join(" "),
    fill: "none", stroke: color, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round"
  }));
  points.forEach(([x, y], index) => {
    const isPeak = values[index] === peak;
    svg.append(node("circle", { cx: x, cy: y, r: isPeak ? 5 : 3.5, fill: color, stroke: "#fff", "stroke-width": 2 }));
    if (labelAll || isPeak) {
      svg.append(node("text", { x, y: y - 10, fill: color, "font-size": 10, "font-weight": isPeak ? 800 : 650, "text-anchor": "middle" }, values[index]));
    }
  });
}

const toDate = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const toKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const formatDate = (key) => new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(toDate(key));

function formatRange(start, end) {
  if (start === end) return formatDate(start);
  const first = toDate(start);
  const last = toDate(end);
  if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) return `${first.getDate()}-${formatDate(end)}`;
  return `${formatDate(start)} - ${formatDate(end)}`;
}

function updateDateControls() {
  if (!selectedFrom) return;
  const range = mode === "range";
  dayModeButton.classList.toggle("active", !range);
  rangeModeButton.classList.toggle("active", range);
  dayModeButton.setAttribute("aria-pressed", String(!range));
  rangeModeButton.setAttribute("aria-pressed", String(range));
  dateTriggerText.textContent = range ? formatRange(selectedFrom, selectedTo) : formatDate(selectedTo);
  const index = availableDates.indexOf(selectedTo);
  previousButton.hidden = range;
  nextButton.hidden = range;
  previousButton.disabled = index <= 0;
  nextButton.disabled = index < 0 || index >= availableDates.length - 1;
  quickRanges.hidden = !range;
  rangeHint.hidden = !range;
  rangeHint.textContent = selectingRange ? "Выберите дату окончания периода" : "Выберите даты начала и окончания периода";
  renderCalendar();
}

function renderCalendar() {
  const month = calendarMonth || toDate(selectedTo);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  monthTitle.textContent = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(month);
  const allowed = new Set(availableDates);
  const offset = (new Date(year, monthIndex, 1, 12).getDay() + 6) % 7;
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < offset; i += 1) {
    const spacer = document.createElement("span");
    spacer.className = "calendar-spacer";
    cells.push(spacer);
  }
  for (let day = 1; day <= days; day += 1) {
    const key = toKey(new Date(year, monthIndex, day, 12));
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<span>${day}</span><i></i>`;
    button.className = "calendar-day";
    if (key < availableDates[0] || key > availableDates[availableDates.length - 1]) {
      button.classList.add("unavailable");
      button.disabled = true;
    } else {
      button.classList.add(allowed.has(key) ? "complete" : "empty");
      button.addEventListener("click", (event) => { event.stopPropagation(); selectDate(key); });
    }
    if (mode === "day" && key === selectedTo) button.classList.add("selected");
    if (mode === "range") {
      if (key > selectedFrom && key < selectedTo) button.classList.add("in-range");
      if (key === selectedFrom) button.classList.add("range-start");
      if (key === selectedTo) button.classList.add("range-end");
    }
    button.setAttribute("aria-label", formatDate(key));
    cells.push(button);
  }
  calendarGrid.replaceChildren(...cells);
}

function closeDatePopover() {
  const unfinished = selectingRange;
  selectingRange = false;
  datePopover.hidden = true;
  dateTrigger.setAttribute("aria-expanded", "false");
  if (unfinished) loadData(selectedFrom, selectedTo);
}

function toggleDatePopover() {
  if (!datePopover.hidden) { closeDatePopover(); return; }
  calendarMonth = toDate(selectedTo);
  renderCalendar();
  datePopover.hidden = false;
  dateTrigger.setAttribute("aria-expanded", "true");
}

function selectDate(key) {
  if (mode === "day") {
    closeDatePopover();
    loadData(key, key);
    return;
  }
  if (!selectingRange) {
    selectedFrom = key;
    selectedTo = key;
    selectingRange = true;
    updateDateControls();
    return;
  }
  const anchor = selectedFrom;
  selectingRange = false;
  closeDatePopover();
  loadData(key < anchor ? key : anchor, key < anchor ? anchor : key);
}

function setMode(next) {
  if (mode === next || !selectedTo) return;
  mode = next;
  selectingRange = false;
  closeDatePopover();
  if (mode === "range") {
    const endIndex = Math.max(0, availableDates.indexOf(selectedTo));
    loadData(availableDates[Math.max(0, endIndex - 6)], availableDates[endIndex]);
  } else {
    loadData(selectedTo, selectedTo);
  }
}

function setQuickRange(range) {
  const endIndex = Math.max(0, availableDates.indexOf(selectedTo));
  const end = availableDates[endIndex];
  let start;
  let last = end;
  if (range === "month") {
    const monthDates = availableDates.filter((date) => date.slice(0, 7) === end.slice(0, 7));
    start = monthDates[0];
    last = monthDates[monthDates.length - 1];
  } else {
    start = availableDates[Math.max(0, endIndex - Number(range) + 1)];
  }
  selectingRange = false;
  closeDatePopover();
  loadData(start, last);
}

function changeMonth(step) {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + step, 1, 12);
  renderCalendar();
}

async function loadData(from = null, to = null) {
  try {
    setText("updateStatus", "Загрузка данных");
    const data = window.computeQueueData(from, to, department);

    queueData = data.chart;
    availableDates = data.availableDates;
    selectedFrom = data.from;
    selectedTo = data.to;
    if (selectedFrom !== selectedTo) mode = "range";
    calendarMonth = toDate(selectedTo);
    updateDateControls();

    applyDepartment();
    if (department === "contact") {
      setText("ccOperators", data.metrics.operators);
      setText("ccOperatorsCaption", data.singleDay ? "максимум за час" : "в среднем за день, максимум за час");
      setText("ccWait", data.metrics.avgWait);
      setText("ccHandled", data.metrics.handled);
      setText("ccMissed", data.metrics.missed);
      renderQueueChart();
      return;
    }
    setText("ticketsCaption", data.singleDay ? "за выбранный день" : "за выбранный период");
    setText("avgWaitCaption", data.singleDay ? "за весь день" : "за весь период");
    setText("insightsEyebrow", data.singleDay ? "ПИКОВЫЕ ЗНАЧЕНИЯ ЗА ДЕНЬ" : "ПИКОВЫЕ ЗНАЧЕНИЯ ЗА ПЕРИОД");

    setText("ticketsValue", data.metrics.tickets);
    setText("avgWaitValue", data.metrics.avgWait);
    setText("maxWaitValue", data.metrics.maxWait);
    setText("avgServiceValue", data.metrics.avgService);
    setText("maxServiceValue", data.metrics.maxService);
    setText("workplacesValue", data.metrics.workplaces);
    setText("peakTicketsHour", `${data.insights.peakTickets.hour}:00`);
    const ticketWord = wordForm(data.insights.peakTickets.value, "талон", "талона", "талонов");
    const peakPeriod = data.singleDay ? "за час" : "в этот час за период";
    setText("peakTicketsText", `Пик потока: ${data.insights.peakTickets.value} ${ticketWord} ${peakPeriod}`);
    setText("peakWaitHour", `${data.insights.peakWait.hour}:00`);
    const minuteWord = wordForm(data.insights.peakWait.value, "минута", "минуты", "минут");
    setText("peakWaitText", `Максимальное среднее время ожидания: ${data.insights.peakWait.value} ${minuteWord}`);
    setText("maxWaitInsight", data.metrics.maxWaitLong);
    const adjustedNote = data.adjusted ? "За выбранный период данные отсутствуют, показан ближайший день. " : "";
    setText("updateStatus", `${adjustedNote}${data.periodLabel} Данные на ${window.QUEUE_SNAPSHOT_DATE}`);
    renderQueueChart();
    if (data.desks) {
      renderDesks(data.desks);
      if (data.primaryErrors) renderPrimaryErrors(data.primaryErrors, data.singleDay);
      renderAnomaly("longService", data.errors.longService, "service");
      renderAnomaly("shortService", data.errors.shortService, "service");
      renderAnomaly("longWait", data.errors.longWait, "wait");
    } else {
      renderErrors(data.errors, data.singleDay);
    }
  } catch (error) {
    setText("updateStatus", "Ошибка загрузки данных");
    console.error(error);
  }
}

dayModeButton.addEventListener("click", () => setMode("day"));
document.getElementById("deptTabs").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-dept]");
  if (button) selectDepartment(button.dataset.dept);
});
rangeModeButton.addEventListener("click", () => setMode("range"));
dateTrigger.addEventListener("click", toggleDatePopover);
document.querySelector("#previousMonth").addEventListener("click", () => changeMonth(-1));
document.querySelector("#nextMonth").addEventListener("click", () => changeMonth(1));
quickRanges.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-range]");
  if (button) setQuickRange(button.dataset.range);
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".date-picker-wrap") && !datePopover.hidden) closeDatePopover();
});
previousButton.addEventListener("click", () => {
  const index = availableDates.indexOf(selectedTo);
  if (index > 0) loadData(availableDates[index - 1], availableDates[index - 1]);
});
nextButton.addEventListener("click", () => {
  const index = availableDates.indexOf(selectedTo);
  if (index >= 0 && index < availableDates.length - 1) loadData(availableDates[index + 1], availableDates[index + 1]);
});

function errorCell(text, className) {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function peopleList(labels) {
  const list = document.createElement("div");
  list.className = "people";
  labels.forEach((label) => {
    const chip = document.createElement("span");
    chip.textContent = label;
    list.append(chip);
  });
  return list;
}

function renderDoubles(doubles) {
  const body = document.getElementById("doublesBody");
  setText("doublesTotals", doubles.length ? `Талонов: ${doubles.length}` : "");
  if (!doubles.length) {
    const row = document.createElement("tr");
    const cell = errorCell("За выбранный период талоны не выявлены");
    cell.colSpan = 4;
    row.append(cell);
    body.replaceChildren(row);
    return;
  }
  body.replaceChildren(...doubles.map((item) => {
    const row = document.createElement("tr");
    const names = document.createElement("td");
    names.append(peopleList(item.names));
    row.append(errorCell(item.date, "date"), errorCell(item.ticket), errorCell(item.place), names);
    return row;
  }));
}

function renderDesks(desks) {
  const body = document.getElementById("desksBody");
  const total = desks.reduce((sum, item) => sum + item.served, 0);
  setText("desksTotals", desks.length ? `Столов: ${desks.length}, талонов: ${total}` : "");
  if (!desks.length) {
    const row = document.createElement("tr");
    const cell = errorCell("За выбранный период обслуженных талонов нет");
    cell.colSpan = 5;
    row.append(cell);
    body.replaceChildren(row);
    return;
  }
  body.replaceChildren(...desks.map((item) => {
    const row = document.createElement("tr");
    row.title = item.place;
    row.append(errorCell(item.desk, "surname"), errorCell(item.served), errorCell(item.avgService), errorCell(item.maxService), errorCell(item.avgWait));
    return row;
  }));
}

function renderPrimaryErrors(data, singleDay) {
  setText("pStatServed", data.served);
  setText("pStatErrors", data.errors);
  setText("pStatFound", data.found);
  setText("pStatShare", data.served ? `${Math.round(data.errors / data.served * 100)}%` : "-");
  document.getElementById("pErrorsDateHead").hidden = singleDay;
  const body = document.getElementById("pErrorsBody");
  if (!data.items.length) {
    const row = document.createElement("tr");
    const cell = errorCell(`За выбранный период ошибки не выявлены. Учёт ошибок ведётся с ${data.fromLabel}`);
    cell.colSpan = singleDay ? 4 : 5;
    row.append(cell);
    body.replaceChildren(row);
    return;
  }
  body.replaceChildren(...data.items.map((item) => {
    const row = document.createElement("tr");
    if (!singleDay) row.append(errorCell(item.date, "date"));
    row.append(errorCell(item.desk, "surname"), errorCell(item.ticket, "ticket"), errorCell(item.duration, "duration"), errorCell(item.reason, "reason"));
    return row;
  }));
}

function renderAnomaly(key, items, strong) {
  const body = document.getElementById(`${key}Body`);
  const byDesk = department === "primary" || department === "mfc";
  setText(`${key}Totals`, items.length ? `Талонов: ${items.length}` : "");
  if (!items.length) {
    const row = document.createElement("tr");
    const cell = errorCell("За выбранный период случаи не выявлены");
    cell.colSpan = byDesk ? 5 : 6;
    row.append(cell);
    body.replaceChildren(row);
    return;
  }
  body.replaceChildren(...items.map((item) => {
    const row = document.createElement("tr");
    row.append(
      errorCell(item.date, "date"),
      errorCell(item.ticket),
      errorCell(item.place),
      errorCell(item.wait, strong === "wait" ? "strong" : ""),
      errorCell(item.service, strong === "service" ? "strong" : "")
    );
    if (!byDesk) row.append(errorCell(item.name || "Не определено", item.name ? "" : "unknown"));
    return row;
  }));
}

function renderErrors(data, singleDay) {
  renderAnomaly("longService", data.longService, "service");
  renderAnomaly("shortService", data.shortService, "service");
  renderAnomaly("longWait", data.longWait, "wait");
  renderDoubles(data.doubles);
  setText("statServed", data.totals.served);
  setText("statErrors", data.totals.errors);
  setText("statNamed", data.totals.named);
  setText("statUnknown", data.totals.unknown);
  document.getElementById("errorsDateHead").hidden = singleDay;

  const body = document.getElementById("errorsBody");
  const items = data.days.flatMap((day) => day.tickets.map((item) => ({ ...item, date: day.date })));
  if (!items.length) {
    const row = document.createElement("tr");
    const cell = errorCell(`За выбранный период ошибки не выявлены. Учёт ошибок ведётся с ${data.fromLabel}`);
    cell.colSpan = singleDay ? 4 : 5;
    row.append(cell);
    body.replaceChildren(row);
    return;
  }
  body.replaceChildren(...items.map((item) => {
    const row = document.createElement("tr");
    if (!singleDay) row.append(errorCell(item.date, "date"));
    row.append(
      errorCell(item.surname || "Не определено", item.surname ? "surname" : "unknown"),
      errorCell(item.ticket, "ticket"),
      errorCell(item.duration, "duration"),
      errorCell(item.reason, "reason")
    );
    return row;
  }));
}

applyDepartment();
loadData();
window.addEventListener("resize", () => {
  renderQueueChart();
});
