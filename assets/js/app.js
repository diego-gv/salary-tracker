"use strict";

const $ = id => document.getElementById(id);
const storageKey = "salary-tracker.v1";
const currentYear = new Date().getFullYear();
const percent = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 2 });
const modificationDateFormat = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" });
const unavailable = "—";
const firstAllowedYear = 1900;
const yearLimit = 200;
let personalYears = [Salary.newYear(currentYear)];
let years = personalYears;
let personalCatalog = Salary.readCatalog({});
let catalog = personalCatalog;
let activeYear = currentYear;
let comparisonMode = "table";
let selectedComparisonYears = null;
const comparisonColors = ["#32658b", "#a25818", "#23734b", "#824595", "#ad3b55", "#007482", "#796610", "#575ec1", "#78452f"];
let personalActive = currentYear;
let demo = false;
let catalogSession = 0;
const catalogEdit = { company: -1, concept: -1 };
let storageProblem = "";
let lastModified = null;
let readingBackup = false;
let companyOptionsInput = null;
let activeCompanyOption = null;

function showStatus(message = "", warning = false) {
  $("status").textContent = message || storageProblem;
  $("status").hidden = !$("status").textContent;
  $("status").classList.toggle("warning", warning || Boolean(storageProblem));
}

try {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) {
    const data = JSON.parse(saved);
    const restoredCatalog = Salary.readCatalog(data);
    personalYears = Salary.validateBackup(data);
    personalCatalog = restoredCatalog;
    catalog = personalCatalog;
    years = personalYears;
    if (typeof data.lastModified === "string" && Number.isFinite(Date.parse(data.lastModified))) {
      lastModified = data.lastModified;
    }
    activeYear = years.some(year => year.year === data.activeYear) ? data.activeYear : Math.max(...years.map(year => year.year));
  }
} catch {
  storageProblem = "No se pudieron leer los datos guardados. Puedes restaurar una copia desde «Mis datos».";
  showStatus();
}

function selected() {
  return years.find(year => year.year === activeYear);
}

function sortedYears() {
  return [...years].sort((a, b) => a.year - b.year);
}

function asBackup() {
  return { version: 1, years: sortedYears(), activeYear, catalog, lastModified: demo ? null : lastModified };
}

function save(message = "", { modified = true } = {}) {
  if (!demo) {
    try {
      const savedAt = modified ? new Date().toISOString() : lastModified;
      localStorage.setItem(storageKey, JSON.stringify({ ...asBackup(), lastModified: savedAt }));
      lastModified = savedAt;
      storageProblem = "";
    } catch {
      storageProblem = "El navegador no pudo guardar los cambios. Descarga una copia desde «Mis datos».";
    }
  }
  showStatus(storageProblem || message);
}

function element(tag, value = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function amountText(cents) {
  return cents === null ? "" : Salary.numberFormat.format(cents / 100);
}

function money(cents) {
  return cents === null ? unavailable : amountText(cents) + " €";
}

function rate(value) {
  return value === null ? unavailable : percent.format(value);
}

function signed(value, formatter) {
  return value > 0 ? "+" + formatter(value) : formatter(value);
}

function changeText(change) {
  if (change.amount === null) return unavailable;
  const amount = signed(change.amount, money);
  return change.rate === null ? amount : amount + " · " + signed(change.rate, rate);
}

function signClass(value) {
  if (value > 0) return "positive";
  if (value < 0) return "negative";
  return "";
}

function yearButton(year, primary = false) {
  const button = element("button", year, primary ? "" : "secondary");
  button.type = "button";
  button.dataset.year = year;
  button.setAttribute("aria-label", "Ver nóminas de " + year);
  if (year === activeYear) button.setAttribute("aria-current", "true");
  return button;
}

function renderEditor() {
  closeCompanyOptions();
  const year = selected();
  $("forecast").value = amountText(year.forecast);
  $("forecast").removeAttribute("aria-invalid");

  const rows = [];
  for (const [index, period] of Salary.periods.entries()) {
    const payment = year.payments[index];
    const entries = payment.allocations ?? [payment];
    entries.forEach((entry, part) => rows.push(renderPaycheck(entry, payment, year, period, index, part, rows.length)));
  }
  $("ledger").replaceChildren(...rows);
}

function renderPaycheck(entry, payment, year, period, index, part, line) {
  const row = element("tr", "", Salary.months.includes(index) ? "" : "extra");
  if (part) row.classList.add("paycheck-subrow");
  const name = part ? "Nómina " + (part + 1) + " de " + period : period;
  const label = element("th");
  label.scope = "row";
  if (part) label.append(element("span", name, "visually-hidden"));
  else label.textContent = period;
  row.append(label);

  for (const [field, title] of [["gross", "Bruto"], ["net", "Neto"]]) {
    const input = element("input", "", "amount");
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.maxLength = 24;
    input.placeholder = unavailable;
    input.dataset.row = index;
    input.dataset.part = part;
    input.dataset.line = line;
    input.dataset.field = field;
    input.value = amountText(entry[field]);
    input.setAttribute("aria-label", title + " en euros de " + name);
    const fieldGroup = element("span", "", "with-unit");
    const unit = element("span", "€");
    unit.setAttribute("aria-hidden", "true");
    fieldGroup.append(input, unit);
    row.insertCell().append(fieldGroup);
  }

  const company = element("input");
  company.maxLength = 120;
  company.value = entry.company ?? "";
  company.placeholder = Salary.paycheckCompany(year, entry) || unavailable;
  company.dataset.row = index;
  company.dataset.part = part;
  company.dataset.field = "company";
  company.setAttribute("aria-label", "Empresa de " + name);
  row.insertCell().append(companyPicker(company, Salary.paycheckCompany(year, entry)));

  const concept = element("select");
  concept.dataset.row = index;
  concept.dataset.part = part;
  concept.dataset.field = "source";
  concept.setAttribute("aria-label", "Concepto de " + name);
  const currentSource = entry.source ?? payment.source;
  const currentLabel = Salary.sourceLabel(currentSource);
  const choices = catalog.origins.map(name => new Option(name, Salary.conceptCode(name)));
  const matching = choices.find(option => option.text === currentLabel);
  if (currentSource && !matching) choices.push(new Option(currentLabel, currentSource));
  concept.replaceChildren(new Option(unavailable, ""), ...choices);
  concept.value = matching?.value ?? currentSource;
  concept.dataset.source = currentSource;
  row.insertCell().append(concept);

  const actionCell = row.insertCell();
  actionCell.className = "paycheck-actions";
  const button = part
    ? iconButton("Quitar nómina " + (part + 1) + " de " + period, "trash-icon", "danger")
    : iconButton("Añadir nómina a " + period, "catalog-plus-icon", "add-entry");
  button.dataset.paycheckAction = part ? "remove" : "add";
  button.dataset.row = index;
  button.dataset.part = part;
  actionCell.append(button);
  return row;
}

function updateCompanyLogo(logo, name) {
  const entry = catalog.companies.find(company => company.name === name);
  logo.hidden = !entry?.logo;
  if (entry?.logo) logo.src = entry.logo;
  else logo.removeAttribute("src");
}

function companyLogoSlot(name) {
  const logoSlot = element("span", "", "company-logo-slot");
  const logo = element("img", "", "company-logo");
  logo.alt = "";
  updateCompanyLogo(logo, name);
  logoSlot.append(logo);
  return logoSlot;
}

function companyPicker(input, name) {
  const field = element("div", "", "paycheck-company company-picker");
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", "company-options");
  input.setAttribute("aria-expanded", "false");

  const toggle = element("button", "", "company-toggle");
  toggle.type = "button";
  toggle.tabIndex = -1;
  toggle.setAttribute("aria-label", "Mostrar empresas del catálogo");
  toggle.append($("company-chevron-icon").content.cloneNode(true));
  field.append(companyLogoSlot(name), input, toggle);

  input.addEventListener("input", () => showCompanyOptions(input, input.value));
  input.addEventListener("click", () => {
    if (companyOptionsInput !== input) showCompanyOptions(input);
  });
  input.addEventListener("keydown", handleCompanyKeys);
  toggle.addEventListener("mousedown", event => event.preventDefault());
  toggle.addEventListener("click", () => {
    const wasOpen = companyOptionsInput === input;
    input.focus();
    if (wasOpen) closeCompanyOptions();
    else showCompanyOptions(input);
  });
  field.addEventListener("focusout", event => {
    if (companyOptionsInput === input && !field.contains(event.relatedTarget)) closeCompanyOptions();
  });
  return field;
}

function showCompanyOptions(input, query = "") {
  const menu = $("company-options");
  const search = query.trim().toLocaleLowerCase("es");
  const matches = catalog.companies.filter(company => company.name.toLocaleLowerCase("es").includes(search));
  if (!search) matches.unshift({ name: "" });
  closeCompanyOptions();
  if (!matches.length) return;

  menu.replaceChildren(...matches.map((company, index) => {
    const option = element("li");
    option.id = "company-option-" + index;
    option.dataset.name = company.name;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    if (company.logo) {
      const logo = element("img", "", "company-logo");
      logo.alt = "";
      logo.src = company.logo;
      option.append(logo);
    }
    if (!company.name) option.setAttribute("aria-label", "Sin empresa");
    option.append(element("span", company.name || unavailable));
    return option;
  }));
  companyOptionsInput = input;
  input.setAttribute("aria-expanded", "true");
  positionCompanyOptions(menu, input.parentElement.getBoundingClientRect());
  menu.hidden = false;
  menu.scrollTop = 0;
}

function positionCompanyOptions(menu, field) {
  const viewport = document.documentElement;
  const edge = 8;
  const width = Math.min(Math.max(180, field.width), viewport.clientWidth - 2 * edge);
  const below = viewport.clientHeight - field.bottom - edge;
  const above = field.top - edge;
  const opensAbove = below < 160 && above > below;
  menu.style.width = width + "px";
  menu.style.left = Math.max(edge, Math.min(field.left, viewport.clientWidth - width - edge)) + "px";
  menu.style.top = opensAbove ? "" : field.bottom + 4 + "px";
  menu.style.bottom = opensAbove ? viewport.clientHeight - field.top + 4 + "px" : "";
  menu.style.maxHeight = Math.min(208, Math.max(0, (opensAbove ? above : below) - 4)) + "px";
}

function closeCompanyOptions() {
  if (!companyOptionsInput) return;
  $("company-options").hidden = true;
  companyOptionsInput.setAttribute("aria-expanded", "false");
  companyOptionsInput.removeAttribute("aria-activedescendant");
  companyOptionsInput = null;
  activeCompanyOption = null;
}

function selectCompanyOption(option) {
  if (!companyOptionsInput || !option) return;
  const input = companyOptionsInput;
  closeCompanyOptions();
  input.value = option.dataset.name;
  commitPaycheckField(input);
  input.focus();
}

function handleCompanyKeys(event) {
  const input = event.currentTarget;
  if (event.key === "Escape" && companyOptionsInput === input) {
    event.preventDefault();
    closeCompanyOptions();
  } else if (event.key === "Enter" && activeCompanyOption) {
    event.preventDefault();
    selectCompanyOption(activeCompanyOption);
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (companyOptionsInput !== input) showCompanyOptions(input);
    if (companyOptionsInput !== input) return;
    event.preventDefault();
    const menu = $("company-options");
    const option = event.key === "ArrowDown"
      ? activeCompanyOption?.nextElementSibling ?? menu.firstElementChild
      : activeCompanyOption?.previousElementSibling ?? menu.lastElementChild;
    activeCompanyOption?.setAttribute("aria-selected", "false");
    activeCompanyOption = option;
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }
}

$("company-options").addEventListener("mousedown", event => event.preventDefault());
$("company-options").addEventListener("click", event => selectCompanyOption(event.target.closest('[role="option"]')));
document.addEventListener("pointerdown", event => {
  if (companyOptionsInput && !companyOptionsInput.parentElement.contains(event.target)
    && !$("company-options").contains(event.target)) closeCompanyOptions();
});
window.addEventListener("resize", closeCompanyOptions);
document.addEventListener("scroll", event => {
  if (event.target !== $("company-options")) closeCompanyOptions();
}, true);

function paycheckFor(input) {
  const payment = selected().payments[input.dataset.row];
  return payment.allocations?.[input.dataset.part] ?? payment;
}

function updatePaycheckInput(input, value) {
  Salary.updatePaycheck(selected().payments[input.dataset.row], Number(input.dataset.part), input.dataset.field, value);
}

function renderSummary(summary) {
  $("summary-year").textContent = activeYear;
  const variance = summary.variance;
  const metrics = [
    ["Bruto registrado", money(summary.gross), summary.grossCount + " importes brutos"],
    ["Neto registrado", money(summary.net), summary.netCount + " importes netos"],
    ["Deducciones", rate(summary.deductionRate), summary.deductions === null ? "Sin periodos con bruto y neto" : money(summary.deductions) + " · " + summary.pairedCount + " periodos"],
    ["Desviación de la previsión", signed(variance.rate, rate), variance.amount === null ? "Previsión " + money(selected().forecast) : signed(variance.amount, money) + " sobre " + money(selected().forecast), signClass(variance.rate)],
  ];
  $("summary").replaceChildren(...metrics.map(([label, value, note, className = ""]) => {
    const metric = element("div");
    metric.append(element("dt", label), element("dd", value, "metric " + className), element("dd", note, "metric-note"));
    return metric;
  }));
}

function renderChart(entries) {
  const chart = $("chart");
  const lastYear = Salary.lastAddableYear();
  const atCapacity = entries.length >= yearLimit;
  $("add-year").disabled = atCapacity;
  for (const [id, year] of [
    ["add-previous-year", entries[0].entry.year - 1],
    ["add-next-year", entries.at(-1).entry.year + 1],
  ]) {
    const button = $(id);
    button.textContent = "+ " + year;
    button.setAttribute("aria-label", "Añadir año " + year);
    button.dataset.year = year;
    button.hidden = atCapacity || year < firstAllowedYear || year > lastYear;
  }
  const values = entries.flatMap(({ summary }) => [summary.gross, summary.net]).filter(value => value !== null);
  $("chart-key").hidden = !values.length;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const buttons = new Map(Array.from(chart.querySelectorAll("[data-year]"), button => [Number(button.dataset.year), button]));
  const rows = entries.map(({ entry, summary }) => {
    const row = element("div", "", "chart-row");
    const series = element("div");
    const hasAmounts = summary.gross !== null || summary.net !== null;
    if (!hasAmounts) series.append(element("p", "Sin nóminas", "chart-empty"));
    for (const [field, label] of hasAmounts ? [["gross", "Bruto"], ["net", "Neto"]] : []) {
      const value = summary[field];
      const line = element("div", "", "chart-series");
      const track = element("div", "", "bar-track");
      track.setAttribute("aria-hidden", "true");
      if (value !== null) {
        const bar = element("div", "", "bar " + field);
        bar.style.left = (Math.min(0, value) - min) / span * 100 + "%";
        bar.style.width = Math.abs(value) / span * 100 + "%";
        track.append(bar);
      }
      const amount = element("span", money(value));
      amount.setAttribute("aria-label", label + " " + entry.year + " · " + (value === null ? "Pendiente" : money(value)));
      line.append(track, amount);
      series.append(line);
    }
    const button = buttons.get(entry.year);
    const emptyYear = Salary.newYear(entry.year, "", Salary.defaultConcept(catalog));
    const disableRemoval = entries.length === 1 && JSON.stringify(entry) === JSON.stringify(emptyYear);
    if (button && (button.getAttribute("aria-current") === "true") === (entry.year === activeYear)) {
      const existing = button.parentElement;
      existing.children[1].replaceWith(series);
      existing.lastElementChild.disabled = disableRemoval;
      return existing;
    }
    const remove = element("button", "", "secondary danger remove-year");
    remove.type = "button";
    remove.dataset.removeYear = entry.year;
    remove.disabled = disableRemoval;
    remove.title = "Eliminar " + entry.year;
    remove.setAttribute("aria-label", remove.title);
    remove.setAttribute("aria-haspopup", "dialog");
    remove.append($("trash-icon").content.cloneNode(true));
    row.append(yearButton(entry.year, entry.year === activeYear), series, remove);
    return row;
  });
  const children = Array.from(chart.children);
  if (rows.length !== children.length || rows.some((row, index) => row !== children[index])) {
    chart.replaceChildren(...rows);
  }
}

function renderCompanies() {
  const groups = Salary.byCompany(selected());
  if (!groups.length) {
    $("company-summary").replaceChildren(element("p", "Aquí se mostrarán los importes del año seleccionado.", "hint"));
    return;
  }
  const table = element("table", "", "company-table");
  table.setAttribute("aria-labelledby", "companies-heading");
  const headings = table.createTHead().insertRow();
  for (const label of ["Empresa", "Bruto", "Neto"]) {
    const th = element("th", label);
    th.scope = "col";
    headings.append(th);
  }
  const body = table.createTBody();
  for (const group of groups) {
    const row = body.insertRow();
    const label = element("th");
    label.scope = "row";
    const company = element("div", "", "paycheck-company");
    company.append(companyLogoSlot(group.name), element("span", group.name || "Sin empresa"));
    label.append(company);
    row.append(label, element("td", money(group.gross)), element("td", money(group.net)));
  }
  $("company-summary").replaceChildren(table);
}

function renderComparison(entries, updateHeading = true) {
  const view = $("comparison-view").value;
  const graphMode = comparisonMode === "graph";
  $("comparison-table").hidden = graphMode;
  $("comparison-graph").hidden = !graphMode;
  if (graphMode) {
    renderComparisonGraph(entries, view);
    return;
  }
  if (updateHeading) {
    const heading = element("tr");
    const firstHeading = element("th", view === "summary" ? "Indicador" : "Periodo");
    firstHeading.scope = "col";
    heading.append(firstHeading);
    for (const { entry } of entries) {
      const current = entry.year === activeYear;
      const cell = element("th", entry.year, current ? "current" : "");
      cell.scope = "col";
      if (current) cell.setAttribute("aria-current", "true");
      heading.append(cell);
    }
    $("comparison-head").replaceChildren(heading);
  }

  const lookup = new Map(entries.map(({ entry, summary }) => [entry.year, summary]));
  const rows = view === "summary" ? [
    ["Total bruto", ({ summary }) => money(summary.gross)],
    ["Total neto", ({ summary }) => money(summary.net)],
    ["Deducciones", ({ summary }) => rate(summary.deductionRate)],
    ["Previsión bruta", ({ entry }) => money(entry.forecast)],
    ["Desviación", ({ summary }) => changeText(summary.variance), ({ summary }) => summary.variance.amount],
    ["Salario medio bruto", ({ summary }) => money(summary.avgGross)],
    ["Salario medio neto", ({ summary }) => money(summary.avgNet)],
    ["Variación del bruto", item => changeText(annualChange(item, "gross")), item => annualChange(item, "gross").amount],
    ["Variación del neto", item => changeText(annualChange(item, "net")), item => annualChange(item, "net").amount],
    ["Importes bruto / neto", ({ summary }) => summary.grossCount + " / " + summary.netCount],
  ] : [
    ...Salary.periods.map((name, index) => [name, ({ entry }) => money(entry.payments[index][view])]),
    ["Total", ({ summary }) => money(summary[view])],
  ];

  function annualChange({ entry, summary }, field) {
    return Salary.change(summary[field], lookup.get(entry.year - 1)?.[field] ?? null);
  }

  $("comparison-body").replaceChildren(...rows.map(([label, value, color]) => {
    const row = element("tr");
    const title = element("th", label);
    title.scope = "row";
    row.append(title);
    for (const entry of entries) {
      const classes = [entry.entry.year === activeYear ? "current" : "", color ? signClass(color(entry)) : ""];
      row.append(element("td", value(entry), classes.join(" ")));
    }
    return row;
  }));
}

function comparisonYears() {
  return selectedComparisonYears ?? new Set(sortedYears().slice(-2).map(entry => entry.year));
}

function renderComparisonGraph(entries, view) {
  let labels;
  let series;
  let description;
  if (view === "summary") {
    labels = entries.map(({ entry }) => ({ short: String(entry.year), full: String(entry.year) }));
    series = [
      { label: "Bruto registrado", color: "#32658b", values: entries.map(({ summary }) => summary.gross) },
      { label: "Neto registrado", color: "#23734b", values: entries.map(({ summary }) => summary.net) },
      { label: "Previsión bruta", color: "#a25818", dashed: true, values: entries.map(({ entry }) => entry.forecast) },
    ];
    description = "Bruto, neto y previsión por año. Los importes exactos están en la tabla de comparativa.";
  } else {
    labels = Salary.periods.map((period, index) => ({
      short: index === 6 ? "☀️" : index === 13 ? "❄️" : period.slice(0, 3),
      full: period,
    }));
    const measure = view === "gross" ? "Bruto" : "Neto";
    series = entries.map(({ entry }, index) => ({
      year: entry.year,
      label: String(entry.year),
      color: comparisonColors[index % comparisonColors.length],
      dashed: index >= comparisonColors.length,
      values: entry.payments.map(payment => payment[view]),
    }));
    description = measure + " por periodo y por año. Los importes exactos están en la tabla de comparativa.";
  }

  const selectedYears = comparisonYears();
  const visible = series.filter(item => item.year === undefined || selectedYears.has(item.year));
  const key = $("comparison-key");
  const region = $("comparison-plot");
  const graph = ComparisonChart.chart(labels, visible, description, region.clientWidth);
  key.hidden = !graph && view === "summary";
  key.replaceChildren(...series.map(item => {
    const label = item.year === undefined
      ? element("span")
      : element("button", "", "secondary comparison-legend-button");
    if (item.year !== undefined) {
      label.type = "button";
      label.dataset.comparisonYear = item.year;
      label.setAttribute("aria-label", "Mostrar " + item.year + " en la gráfica");
      label.setAttribute("aria-pressed", String(selectedYears.has(item.year)));
    }
    const swatch = element("i", "", "comparison-swatch");
    swatch.setAttribute("aria-hidden", "true");
    swatch.style.color = item.color;
    label.append(swatch, element("span", item.label));
    return label;
  }));
  const message = visible.length ? "No hay importes registrados en los años visibles." : "Selecciona un año para mostrarlo en la gráfica.";
  region.replaceChildren(graph ?? element("p", message, "chart-empty"));
  region.tabIndex = graph ? 0 : -1;
}

function renderResults(updateHeading = true) {
  const entries = sortedYears().map(entry => ({ entry, summary: Salary.summarize(entry) }));
  renderSummary(entries.find(({ entry }) => entry.year === activeYear).summary);
  renderChart(entries);
  renderCompanies();
  renderComparison(entries, updateHeading);
}

function render() {
  renderEditor();
  renderResults();
}

function selectYear(year, { modified = false } = {}) {
  activeYear = year;
  save("", { modified });
  render();
}

function updateAmount(input) {
  const cents = Salary.parseAmount(input.value);
  const isForecast = input.id === "forecast";
  if (Number.isNaN(cents) || (isForecast && cents < 0)) {
    input.setAttribute("aria-invalid", "true");
    showStatus(isForecast ? "Introduce una previsión válida de cero o más euros." : "Introduce un importe válido en euros, con un máximo de dos decimales.", true);
    return false;
  }
  if (isForecast) selected().forecast = cents;
  else updatePaycheckInput(input, cents);
  input.value = amountText(cents);
  input.removeAttribute("aria-invalid");
  save();
  renderResults(false);
  return true;
}

$("forecast").addEventListener("change", event => updateAmount(event.target));
$("forecast").addEventListener("keydown", event => {
  if (event.key === "Enter") updateAmount(event.target);
  if (event.key === "Escape") restoreAmount(event.target, selected().forecast);
});
function refreshComparison() {
  renderComparison(sortedYears().map(entry => ({ entry, summary: Salary.summarize(entry) })));
}

$("comparison-view").addEventListener("change", refreshComparison);
window.addEventListener("resize", () => {
  if (comparisonMode === "graph") refreshComparison();
});
$("comparison-mode").addEventListener("click", event => {
  comparisonMode = comparisonMode === "table" ? "graph" : "table";
  event.currentTarget.setAttribute("aria-pressed", String(comparisonMode === "graph"));
  refreshComparison();
});
$("comparison-key").addEventListener("click", event => {
  const button = event.target.closest("[data-comparison-year]");
  if (!button) return;
  const year = Number(button.dataset.comparisonYear);
  selectedComparisonYears ??= comparisonYears();
  if (selectedComparisonYears.has(year)) selectedComparisonYears.delete(year);
  else selectedComparisonYears.add(year);
  refreshComparison();
  $("comparison-key").querySelector('[data-comparison-year="' + year + '"]').focus();
});
$("chart").addEventListener("click", event => {
  const remove = event.target.closest("[data-remove-year]");
  if (remove) {
    if (!remove.disabled) removeYear(Number(remove.dataset.removeYear));
    return;
  }
  const button = event.target.closest("[data-year]");
  if (!button) return;
  selectYear(Number(button.dataset.year));
  focusActiveYear();
});

function focusActiveYear() {
  $("chart").querySelector('[aria-current="true"]').focus();
}

function restoreAmount(input, value) {
  input.value = amountText(value);
  input.removeAttribute("aria-invalid");
  showStatus();
}

$("ledger").addEventListener("change", event => {
  const input = event.target;
  if (input.matches(".amount")) {
    updateAmount(input);
  } else if (input.dataset.field === "company" || input.dataset.field === "source") {
    commitPaycheckField(input);
  }
});

function commitPaycheckField(input) {
  input.value = input.value.trim();
  if (input.dataset.field === "company") {
    updatePaycheckInput(input, input.value || null);
    input.placeholder = unavailable;
    updateCompanyLogo(input.previousElementSibling.firstElementChild, input.value);
  } else {
    updatePaycheckInput(input, input.value);
    input.dataset.source = input.value;
  }
  save();
  renderCompanies();
}
$("ledger").addEventListener("keydown", event => {
  const input = event.target;
  if (!input.matches(".amount")) return;
  const { line, field } = input.dataset;
  if (event.key === "Escape") restoreAmount(input, paycheckFor(input)[field]);
  if (event.key === "Enter" && updateAmount(input)) {
    event.preventDefault();
    const next = $("ledger").querySelector('[data-line="' + (Number(line) + (event.shiftKey ? -1 : 1)) + '"][data-field="' + field + '"]');
    next?.focus();
    next?.select();
  }
});
$("ledger").addEventListener("paste", event => {
  const input = event.target;
  const text = event.clipboardData?.getData("text/plain") || "";
  if (!input.matches(".amount") || !/[\t\r\n]/.test(text)) return;
  event.preventDefault();
  try {
    const changes = Salary.pasteAmounts(text, Number(input.dataset.line), input.dataset.field, $("ledger").children.length);
    for (const { row, field, amount } of changes) {
      const cell = $("ledger").querySelector('[data-line="' + row + '"][data-field="' + field + '"]');
      updatePaycheckInput(cell, amount);
      cell.value = amountText(amount);
      cell.removeAttribute("aria-invalid");
    }
    save(changes.length + " celdas actualizadas.");
    renderResults(false);
  } catch (error) {
    showStatus(error.message, true);
  }
});

$("toggle-demo").addEventListener("click", () => {
  if (!demo) {
    personalActive = activeYear;
    years = Salary.demoYears();
    catalog = Salary.demoCatalog();
    activeYear = Math.max(...years.map(year => year.year));
  } else {
    years = personalYears;
    catalog = personalCatalog;
    activeYear = personalActive;
  }
  demo = !demo;
  selectedComparisonYears = null;
  $("toggle-demo").title = demo ? "Salir de la demo" : "Ver demo";
  $("toggle-demo").setAttribute("aria-pressed", String(demo));
  $("demo-notice").hidden = !demo;
  showStatus();
  render();
});

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}

$("add-year").addEventListener("click", () => {
  if (!$("year-popover").hidden) {
    closeYearPopover();
    return;
  }
  $("year-error").textContent = "";
  const next = Math.max(...years.map(year => year.year)) + 1;
  const latest = Salary.lastAddableYear();
  $("new-year").value = next <= latest ? next : "";
  $("new-year").removeAttribute("aria-invalid");
  $("year-popover").hidden = false;
  $("add-year").setAttribute("aria-expanded", "true");
  $("new-year").focus();
  $("new-year").select();
});

function closeYearPopover() {
  $("year-popover").hidden = true;
  $("add-year").setAttribute("aria-expanded", "false");
}

$("year-custom").addEventListener("keydown", event => {
  if (event.key !== "Escape" || $("year-popover").hidden) return;
  event.preventDefault();
  closeYearPopover();
  $("add-year").focus();
});

document.addEventListener("click", event => {
  if (!$("year-popover").hidden && !$("year-custom").contains(event.target)) closeYearPopover();
});

for (const id of ["add-previous-year", "add-next-year"]) {
  $(id).addEventListener("click", event => addYear(Number(event.currentTarget.dataset.year)));
}

$("year-form").addEventListener("submit", event => {
  event.preventDefault();
  const field = $("new-year");
  const value = field.value.trim();
  const year = Number(value);
  const latest = Salary.lastAddableYear();
  if (!/^\d{4}$/.test(value) || year < firstAllowedYear || year > latest) {
    $("year-error").textContent = "Introduce un año entre " + firstAllowedYear + " y " + latest + ".";
    field.setAttribute("aria-invalid", "true");
    field.focus();
    return;
  }
  if (years.some(entry => entry.year === year)) {
    $("year-error").textContent = "Este año ya está en el historial.";
    field.setAttribute("aria-invalid", "true");
    field.focus();
    return;
  }
  closeYearPopover();
  addYear(year);
});

function addYear(year) {
  if (years.length >= yearLimit || !Number.isInteger(year) || year < firstAllowedYear || year > Salary.lastAddableYear()
    || years.some(entry => entry.year === year)) return;
  years.push(Salary.newYear(year, "", Salary.defaultConcept(catalog)));
  selectYear(year, { modified: true });
  focusActiveYear();
}

function confirmAction(title, message, label, action) {
  const dialog = $("confirm-dialog");
  $("confirm-title").textContent = title;
  $("confirm-message").textContent = message;
  $("confirm-action").textContent = label;
  dialog.returnValue = "";
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "confirm") action();
  }, { once: true });
  dialog.showModal();
}

function removeYear(year) {
  confirmAction("Eliminar " + year, "Se eliminarán todos los datos de este año, incluidas las nóminas y la previsión.", "Eliminar año", () => {
    years.splice(years.findIndex(entry => entry.year === year), 1);
    selectedComparisonYears?.delete(year);
    if (!years.length) years.push(Salary.newYear(currentYear, "", Salary.defaultConcept(catalog)));
    if (activeYear === year) activeYear = Math.max(...years.map(entry => entry.year));
    render();
    save("Año " + year + " eliminado.");
    focusActiveYear();
  });
}

for (const id of ["fill-start", "fill-end"]) {
  $(id).replaceChildren(...Salary.months.map(index => new Option(Salary.periods[index], index)));
}
$("open-fill").addEventListener("click", () => {
  $("fill-form").reset();
  $("fill-end").selectedIndex = Salary.months.length - 1;
  $("fill-company").replaceChildren(new Option(unavailable, ""), ...catalog.companies.map(({ name }) => new Option(name, name)));
  $("fill-concept").replaceChildren(new Option(unavailable, ""), ...catalog.origins.map(name => new Option(name, Salary.conceptCode(name))));
  $("fill-company").selectedIndex = $("fill-concept").selectedIndex = 0;
  $("fill-error").textContent = "";
  $("fill-dialog").showModal();
});
$("clear-year").addEventListener("click", () => {
  const year = selected();
  confirmAction("Limpiar " + year.year, "Se vaciarán todas las nóminas, pagas extra y la previsión de este año.", "Limpiar año", () => {
    years[years.indexOf(year)] = Salary.newYear(year.year, "", "");
    save("Año " + year.year + " limpiado.");
    render();
    $("clear-year").focus();
  });
});
$("fill-form").addEventListener("submit", event => {
  event.preventDefault();
  const start = Number($("fill-start").value);
  const end = Number($("fill-end").value);
  const gross = Salary.parseAmount($("fill-gross").value);
  const net = Salary.parseAmount($("fill-net").value);
  const company = $("fill-company").value;
  const source = $("fill-concept").value;
  if (start > end || [gross, net].some(Number.isNaN) || (gross === null && net === null && company === "" && !source)) {
    $("fill-error").textContent = "Selecciona un intervalo válido e indica algún importe, empresa o concepto.";
    return;
  }
  let filled = 0;
  const includeExtras = $("fill-pay-count").value === "14";
  const year = selected();
  for (const row of Salary.periods.keys()) {
    const extra = !Salary.months.includes(row);
    const month = extra ? row - 1 : row;
    if ((extra && !includeExtras) || month < start || month > end) continue;
    const payment = year.payments[row];
    const entry = payment.allocations?.[0] ?? payment;
    for (const [field, amount] of [["gross", gross], ["net", net]]) {
      if (entry[field] === null && amount !== null) {
        Salary.updatePaycheck(payment, 0, field, amount);
        filled += 1;
      }
    }
    if (company && !Salary.paycheckCompany(year, entry)) {
      Salary.updatePaycheck(payment, 0, "company", company);
      filled += 1;
    }
    if (source && !(entry.source ?? payment.source)) {
      Salary.updatePaycheck(payment, 0, "source", source);
      filled += 1;
    }
  }
  if (!filled) {
    $("fill-error").textContent = "No hay campos vacíos para los datos indicados en el intervalo.";
    return;
  }
  $("fill-dialog").close();
  save("Nóminas actualizadas.");
  render();
});

$("ledger").addEventListener("click", event => {
  const button = event.target.closest("[data-paycheck-action]");
  if (!button) return;
  const index = Number(button.dataset.row);
  const payment = selected().payments[index];
  if (button.dataset.paycheckAction === "add") {
    const part = Salary.addPaycheck(payment, Salary.defaultConcept(catalog));
    save();
    render();
    $("ledger").querySelector('[data-row="' + index + '"][data-part="' + part + '"][data-field="gross"]').focus();
    return;
  }
  const part = Number(button.dataset.part);
  const entry = payment.allocations[part];
  const remove = () => {
    Salary.removePaycheck(payment, part);
    save();
    render();
    $("ledger").querySelector('[data-row="' + index + '"][data-paycheck-action="add"]').focus();
  };
  if (entry.gross !== null || entry.net !== null || entry.company
    || (entry.source && entry.source !== Salary.defaultConcept(catalog))) {
    confirmAction("Quitar nómina " + (part + 1) + " de " + Salary.periods[index], "Se eliminarán los importes, la empresa y el concepto de esta nómina.", "Quitar nómina", remove);
  } else {
    remove();
  }
});

function catalogEntries(kind) {
  return kind === "company" ? catalog.companies : catalog.origins;
}

function catalogEntryName(entry) {
  return typeof entry === "string" ? entry : entry.name;
}

function iconButton(title, icon, className = "") {
  const button = element("button", "", "secondary compact-icon-button " + className);
  button.type = "button";
  button.title = title;
  button.setAttribute("aria-label", title);
  button.append($(icon).content.cloneNode(true));
  return button;
}

function catalogAction(action, title, icon) {
  const classes = { delete: "danger", add: "add-entry" };
  const button = iconButton(title, icon, classes[action]);
  button.dataset.catalogAction = action;
  return button;
}
function renderCatalog(kind) {
  const entries = catalogEntries(kind);
  const editing = catalogEdit[kind];
  const companies = kind === "company";
  const rows = entries.map((entry, index) => {
    if (editing === index) return renderCatalogEditor(kind, entry);
    const row = element("tr");
    const name = catalogEntryName(entry);
    const label = element("th", name);
    label.scope = "row";
    row.append(label);
    if (companies) {
      const cell = row.insertCell();
      cell.className = "catalog-logo-cell";
      if (entry.logo) {
        const logo = element("img", "", "company-logo");
        logo.alt = "";
        logo.src = entry.logo;
        cell.append(logo);
      } else {
        cell.textContent = unavailable;
      }
    }

    const actions = element("div", "", "actions catalog-row-actions");
    for (const [action, title, icon] of [["edit", "Editar", "catalog-edit-icon"], ["delete", "Eliminar", "trash-icon"]]) {
      const button = catalogAction(action, title + " " + name, icon);
      button.dataset.catalogIndex = index;
      button.disabled = editing !== -1;
      actions.append(button);
    }
    row.insertCell().append(actions);
    return row;
  });
  if (editing === entries.length) rows.push(renderCatalogEditor(kind));
  const addRow = element("tr", "", "catalog-add-row");
  const addCell = addRow.insertCell();
  addCell.colSpan = companies ? 3 : 2;
  const add = catalogAction("add", companies ? "Añadir empresa" : "Añadir concepto", "catalog-plus-icon");
  add.disabled = editing !== -1;
  addCell.append(add);
  rows.push(addRow);
  $(`catalog-${kind}-rows`).replaceChildren(...rows);
}

function renderCatalogEditor(kind, entry) {
  const row = element("tr", "", "catalog-editor");
  const companies = kind === "company";
  const name = element("input");
  name.id = `catalog-${kind}-name`;
  name.required = true;
  name.maxLength = 120;
  name.placeholder = companies ? "Nombre de la empresa" : "Descripción";
  name.setAttribute("aria-label", name.placeholder);
  name.value = entry === undefined ? "" : catalogEntryName(entry);
  row.insertCell().append(name);

  if (companies) {
    const cell = row.insertCell();
    cell.className = "catalog-logo-cell";
    const controls = element("div", "", "catalog-logo-actions");
    const picker = element("label", "", "catalog-logo-picker");
    picker.title = "Seleccionar logo";
    const file = element("input", "", "visually-hidden");
    file.id = "catalog-company-logo";
    file.type = "file";
    file.accept = "image/png,image/jpeg,image/webp";
    file.setAttribute("aria-label", "Seleccionar logo");
    const feedback = element("span", "", "visually-hidden");
    feedback.setAttribute("role", "status");
    picker.append(file, $("catalog-upload-icon").content.cloneNode(true), feedback);
    controls.append(picker);
    cell.append(controls);

    const removeLogo = entry?.logo ? element("button", "", "secondary danger compact-icon-button catalog-remove-logo") : null;
    if (removeLogo) {
      removeLogo.id = "catalog-company-remove-logo";
      removeLogo.type = "button";
      removeLogo.title = "Quitar logo actual";
      removeLogo.setAttribute("aria-label", removeLogo.title);
      removeLogo.setAttribute("aria-pressed", "false");
      removeLogo.append($("trash-icon").content.cloneNode(true));
      controls.append(removeLogo);
      removeLogo.addEventListener("click", () => {
        const marked = removeLogo.getAttribute("aria-pressed") !== "true";
        removeLogo.setAttribute("aria-pressed", String(marked));
        if (marked) {
          file.value = "";
          updateLogoPicker();
        }
      });
    }

    file.addEventListener("change", () => {
      if (file.files.length) removeLogo?.setAttribute("aria-pressed", "false");
      updateLogoPicker();
    });

    function updateLogoPicker() {
      const selected = file.files[0];
      picker.title = selected?.name ?? "Seleccionar logo";
      picker.dataset.selected = String(Boolean(selected));
      feedback.textContent = selected ? "Logo seleccionado: " + selected.name : "";
    }
  }

  const actions = element("div", "", "actions catalog-row-actions");
  const submit = catalogAction("save", "Guardar cambios", "catalog-save-icon");
  submit.id = `catalog-${kind}-submit`;
  submit.type = "submit";
  const cancel = catalogAction("cancel", "Cancelar edición", "catalog-cancel-icon");
  cancel.id = `catalog-${kind}-cancel`;
  actions.append(submit, cancel);
  row.insertCell().append(actions);
  return row;
}

function setCatalogEdit(kind, index = -1) {
  catalogEdit[kind] = index;
  $(`catalog-${kind}-error`).textContent = "";
  renderCatalog(kind);
  if (index >= 0) $(`catalog-${kind}-name`).focus();
}

function focusCatalogAdd(kind) {
  $(`catalog-${kind}-rows`).querySelector('[data-catalog-action="add"]').focus();
}

function refreshCatalog(kind, message) {
  save();
  $("catalog-status").textContent = storageProblem || message;
  renderCatalog(kind);
  renderEditor();
  renderCompanies();
}

$("open-catalog").addEventListener("click", () => {
  catalogSession += 1;
  for (const kind of ["company", "concept"]) setCatalogEdit(kind);
  $("catalog-status").textContent = "";
  $("catalog-dialog").showModal();
  focusCatalogAdd("company");
});
$("catalog-dialog").addEventListener("close", () => { catalogSession += 1; });

for (const kind of ["company", "concept"]) {
  $(`catalog-${kind}-rows`).addEventListener("click", event => {
    const button = event.target.closest("[data-catalog-action]");
    if (!button || button.disabled) return;
    const entries = catalogEntries(kind);
    const action = button.dataset.catalogAction;
    if (action === "add" || action === "edit") {
      setCatalogEdit(kind, action === "add" ? entries.length : Number(button.dataset.catalogIndex));
      return;
    }
    if (action === "cancel") {
      setCatalogEdit(kind);
      focusCatalogAdd(kind);
      return;
    }
    if (action !== "delete") return;

    const index = Number(button.dataset.catalogIndex);
    const name = catalogEntryName(entries[index]);
    confirmAction("Eliminar «" + name + "»", "Se quitará del catálogo. Las nóminas ya registradas conservarán esta referencia.", "Eliminar", () => {
      if (kind === "concept") Salary.retireConcept(years, name);
      entries.splice(index, 1);
      refreshCatalog(kind, "Entrada eliminada.");
      focusCatalogAdd(kind);
    });
  });
}

async function readCompanyLogo(file) {
  if (!file) return "";
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error("Selecciona una imagen PNG, JPEG o WebP de hasta 8 MB.");
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("No se pudo leer el logo. Prueba con otra imagen.");
  });
  try {
    const size = Math.min(1, 64 / Math.max(bitmap.width, bitmap.height));
    const canvas = element("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * size));
    canvas.height = Math.max(1, Math.round(bitmap.height * size));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    bitmap.close();
  }
}

for (const kind of ["company", "concept"]) {
  $(`catalog-${kind}-form`).addEventListener("submit", async event => {
    event.preventDefault();
    const index = catalogEdit[kind];
    const button = $(`catalog-${kind}-submit`);
    if (index < 0 || !button || button.disabled) return;
    const isCompany = kind === "company";
    const field = $(`catalog-${kind}-name`);
    const cancel = $(`catalog-${kind}-cancel`);
    const errorField = $(`catalog-${kind}-error`);
    const name = field.value.trim();
    const entries = catalogEntries(kind);
    const prior = entries[index];
    const duplicate = entries.some((entry, position) => position !== index
      && catalogEntryName(entry).toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));
    $("catalog-status").textContent = "";
    if (!name || duplicate) {
      errorField.textContent = name ? "Ya existe una entrada con ese valor." : "Completa este campo.";
      field.focus();
      return;
    }

    const session = catalogSession;
    errorField.textContent = "";
    button.disabled = true;
    cancel.disabled = true;
    try {
      let next = name;
      if (isCompany) {
        const file = $("catalog-company-logo").files[0];
        const removeLogo = $("catalog-company-remove-logo")?.getAttribute("aria-pressed") === "true";
        const logo = file ? await readCompanyLogo(file)
          : removeLogo ? "" : prior?.logo ?? "";
        next = { name, logo };
      }
      if (!$("catalog-dialog").open || session !== catalogSession) return;
      if (prior !== undefined && catalogEntryName(prior) !== name) {
        if (isCompany) Salary.renameCompany(years, prior.name, name);
        else Salary.renameConcept(years, prior, name);
      }
      entries[index] = next;
      catalogEdit[kind] = -1;
      refreshCatalog(kind, prior === undefined ? "Añadido al catálogo." : "Cambios guardados.");
      focusCatalogAdd(kind);
    } catch (error) {
      if (session === catalogSession) errorField.textContent = error.message;
    } finally {
      if (session === catalogSession) {
        button.disabled = false;
        cancel.disabled = false;
      }
    }
  });
}

$("open-data").addEventListener("click", () => {
  $("data-description").textContent = demo
    ? "Las descargas contienen los datos del ejemplo que estás viendo."
    : "La copia incluye las nóminas, las previsiones de todos los años y el catálogo de empresas y conceptos.";
  $("data-meta").hidden = demo;
  if (lastModified) {
    const modification = element("time", modificationDateFormat.format(new Date(lastModified)));
    modification.dateTime = lastModified;
    $("data-last-modified").replaceChildren(modification);
  } else {
    $("data-last-modified").textContent = "Sin fecha registrada";
  }
  $("data-storage-warning").textContent = storageProblem;
  $("data-storage-warning").hidden = demo || !storageProblem;
  $("import-area").hidden = demo;
  $("import-pick").hidden = demo;
  $("import-submit").hidden = demo;
  $("download-template").download = backupFilename(Salary.csvVersion, "csv", "plantilla-historial-salarial");
  for (const prefix of ["csv-import", "import"]) {
    $(prefix + "-form").reset();
    $(prefix + "-error").textContent = "";
    $(prefix + "-name").textContent = "";
    $(prefix + "-submit").disabled = true;
  }
  $("data-dialog").showModal();
});

function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = element("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function backupFilename(version, format, basename = "historial-salarial") {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
  return basename + "-v" + version + "-" + date + "." + format;
}

$("backup").addEventListener("click", () => {
  const backup = asBackup();
  download(JSON.stringify(backup, null, 2), backupFilename(backup.version, "json"), "application/json");
});
$("download-csv").addEventListener("click", () => {
  download(Salary.toCsv(asBackup()), backupFilename(Salary.csvVersion, "csv"), "text/csv;charset=utf-8");
});

function reviewImport(data, format) {
  const imported = Salary.validateBackup(data);
  const importedCatalog = Salary.readCatalog(data);
  const count = imported.flatMap(year => year.payments).flatMap(payment => payment.allocations ?? [payment])
    .filter(payment => payment.gross !== null || payment.net !== null).length;
  const quantities = [[imported.length, "año"], [count, "nómina"],
    [importedCatalog.companies.length, "empresa"], [importedCatalog.origins.length, "concepto"]];
  const summary = [format, ...quantities.map(([number, noun]) => number + " " + noun + (number === 1 ? "" : "s"))].join(" · ") + ".";
  confirmAction("Revisar importación", summary + " La restauración reemplazará el historial y el catálogo guardados.", "Restaurar", () => {
    personalYears = imported;
    years = personalYears;
    personalCatalog = importedCatalog;
    catalog = personalCatalog;
    selectedComparisonYears = null;
    activeYear = years.some(year => year.year === data.activeYear) ? data.activeYear : Math.max(...years.map(year => year.year));
    lastModified = typeof data.lastModified === "string" && Number.isFinite(Date.parse(data.lastModified)) ? data.lastModified : null;
    $("data-dialog").close();
    render();
    save("Copia restaurada.", { modified: format === "CSV" && lastModified === null });
  });
}

for (const [prefix, format, parse] of [["csv-import", "CSV", Salary.fromCsv], ["import", "JSON", JSON.parse]]) {
  const input = $(prefix + "-file");
  const button = $(prefix + "-submit");
  const errorField = $(prefix + "-error");
  $(prefix + "-pick").addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files[0];
    $(prefix + "-name").textContent = file?.name ?? "";
    button.disabled = !file;
    errorField.textContent = "";
  });
  $(prefix + "-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = input.files[0];
    if (!file || demo || readingBackup) return;
    readingBackup = true;
    button.disabled = true;
    errorField.textContent = "";
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error("El archivo debe ocupar 8 MB o menos.");
      const content = await file.text();
      if (!$("data-dialog").open || input.files[0] !== file) return;
      reviewImport(parse(content), format);
    } catch (error) {
      errorField.textContent = error instanceof SyntaxError ? "El archivo no contiene un JSON válido." : error.message;
    } finally {
      readingBackup = false;
      button.disabled = !input.files.length;
    }
  });
}

render();
