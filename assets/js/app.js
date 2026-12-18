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
let dataDialogSession = 0;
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
  $("ledger-year").textContent = year.year;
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
  concept.title = currentLabel || unavailable;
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
    ? iconButton("Eliminar desglose", "trash-icon", "danger")
    : iconButton("Añadir desglose", "catalog-plus-icon", "add-entry");
  button.setAttribute("aria-label", part ? "Eliminar desglose " + (part + 1) + " de " + period : "Añadir desglose en " + period);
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
  Salary.applyPaycheckChanges(selected(), [paycheckChange(input, value)]);
}

function paycheckChange(input, value) {
  return { row: Number(input.dataset.row), part: Number(input.dataset.part), field: input.dataset.field, value };
}

function renderSummary(summary) {
  $("summary-year").textContent = activeYear;
  const variance = summary.variance;
  const metrics = [
    ["Bruto registrado", money(summary.gross), summary.grossCount + " importes brutos"],
    ["Neto registrado", money(summary.net), summary.netCount + " importes netos"],
    ["Deducciones", rate(summary.deductionRate), summary.deductions === null ? "Sin nóminas con bruto y neto" : money(summary.deductions) + " · " + summary.pairedCount + (summary.pairedCount === 1 ? " nómina" : " nóminas")],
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
      existing.lastElementChild.setAttribute("aria-haspopup", hasAmounts ? "dialog" : "false");
      return existing;
    }
    const remove = element("button", "", "secondary danger remove-year");
    remove.type = "button";
    remove.dataset.removeYear = entry.year;
    remove.disabled = disableRemoval;
    remove.title = "Eliminar " + entry.year;
    remove.setAttribute("aria-label", remove.title);
    remove.setAttribute("aria-haspopup", hasAmounts ? "dialog" : "false");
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

const comparisonYearMarks = {
  partial: { icon: "#icon-year-partial", label: "Parcial", colorClass: "comparison-partial" },
  extrapolation: { icon: "#icon-year-extrapolation", label: "Extrapolación", colorClass: "comparison-extrapolation" },
};

function comparisonYearMark({ icon, label, colorClass }) {
  const mark = element("span", "", "comparison-year-status " + colorClass);
  mark.setAttribute("aria-hidden", "true");
  mark.title = label;
  mark.append(comparisonIcon(icon));
  return mark;
}

function comparisonIcon(reference) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  icon.setAttribute("class", "ui-icon");
  icon.setAttribute("aria-hidden", "true");
  use.setAttribute("href", reference);
  icon.append(use);
  return icon;
}

function renderComparisonYearLegend(showExtrapolation) {
  const legend = $("comparison-year-legend");
  const marks = [comparisonYearMarks.partial];
  if (showExtrapolation) marks.push(comparisonYearMarks.extrapolation);
  legend.replaceChildren(...marks.map(mark => {
    const item = element("span", "", "comparison-year-legend-item");
    item.append(comparisonYearMark(mark), element("span", mark.label));
    return item;
  }));
}

function renderComparison(entries) {
  const view = $("comparison-view").value;
  const graphMode = comparisonMode === "graph";
  const isSummary = view === "summary";
  const isDeductions = view === "deductions";
  const tableRegion = $("comparison-table");
  tableRegion.hidden = graphMode;
  $("comparison-graph").hidden = !graphMode;
  renderComparisonInfo(view);
  if (graphMode) {
    renderComparisonGraph(entries, view);
    return;
  }
  tableRegion.style.setProperty("--comparison-column-count", String(entries.length + 1));
  const heading = element("tr");
  const firstHeading = element("th", isSummary || isDeductions ? "Indicador" : "Periodo");
  firstHeading.scope = "col";
  heading.append(firstHeading);
  for (const { entry, summary } of entries) {
    const current = entry.year === activeYear;
    const cell = element("th", entry.year, current ? "current" : "");
    cell.scope = "col";
    if (current) cell.setAttribute("aria-current", "true");
    const partial = (summary.gross !== null || summary.net !== null)
      && (!summary.monthlyComplete.gross || !summary.monthlyComplete.net);
    const marks = [
      partial && comparisonYearMarks.partial,
      summary.hasExtrapolation && comparisonYearMarks.extrapolation,
    ].filter(Boolean);
    if (marks.length) {
      cell.setAttribute("aria-label", [entry.year, ...marks.map(mark => mark.label)].join(", "));
      cell.append(...marks.map(comparisonYearMark));
    }
    heading.append(cell);
  }
  $("comparison-head").replaceChildren(heading);
  renderComparisonYearLegend(entries.some(({ summary }) => summary.hasExtrapolation));

  const previousYears = new Map(entries.map(({ entry, summary }) => [entry.year, summary]));
  const variationHelp = [
    ["Año anterior", "La diferencia se muestra en porcentaje y en euros."],
  ];
  const averageHelp = [
    ["Cálculo", "Total anual dividido entre los periodos con importe registrado."],
  ];
  const summaryRows = [
    ["Total bruto", ({ summary }) => money(summary.gross), "comparison-total"],
    ["Total neto", ({ summary }) => money(summary.net), "comparison-total"],
    ["Cobertura", ({ summary }) => comparisonCoverage(summary.coverage), "", [
      ["9/12 (+1)", "Nueve meses y una paga extra con importes sin extrapolar."],
      ["Bruto y neto", "Se muestran por separado cuando su cobertura es distinta."],
    ]],
    ["Variación del bruto", item => annualChange(item, "gross"), "comparison-section-start", variationHelp],
    ["Variación del neto", item => annualChange(item, "net"), "", variationHelp],
    ["Previsión bruta", ({ entry }) => money(entry.forecast), "comparison-section-start"],
    ["Balance de la previsión", ({ entry, summary }) => comparisonForecast(entry.forecast, summary), "", [
      ["Con meses pendientes de bruto", "El porcentaje indica qué parte del bruto previsto está registrada."],
      ["Con el bruto de los 12 meses completo", "Se muestra la diferencia frente a la previsión en porcentaje y en euros."],
    ]],
    ["Bruto medio por periodo", ({ summary }) => money(summary.avgGross), "comparison-section-start", averageHelp],
    ["Neto medio por periodo", ({ summary }) => money(summary.avgNet), "", averageHelp],
    ["Deducciones totales", ({ summary }) => summary.deductions === null ? unavailable : {
      value: summary.deductionRate === null ? money(summary.deductions) : rate(summary.deductionRate),
      note: summary.deductionRate === null ? "" : money(summary.deductions),
    }, "", [
      ["Bruto − neto", "Se calcula con las nóminas que tienen ambos importes. El porcentaje se calcula sobre el bruto de esas nóminas."],
      ["Qué incluye", "La retención del IRPF, las cotizaciones del trabajador y otros descuentos que reduzcan el neto."],
    ]],
  ];
  const deductionRows = [
    ["Deducciones sobre el bruto", ({ summary }) => rate(summary.deductionRate)],
    ["Deducciones totales", ({ summary }) => money(summary.deductions)],
  ];
  const periodRows = [
    ...Salary.periods.map((name, index) => [name, ({ entry, summary }) => {
      const value = money(entry.payments[index][view]);
      return summary.extrapolatedPeriods[index][view] ? {
        value,
        tone: "comparison-extrapolation",
        description: "Incluye importes extrapolados",
      } : value;
    }]),
    ["Total", ({ summary }) => money(summary[view])],
  ];

  const rows = { summary: summaryRows, deductions: deductionRows }[view] ?? periodRows;

  function annualChange({ entry, summary }, field) {
    const previous = previousYears.get(entry.year - 1);
    const change = Salary.change(summary[field], previous?.[field] ?? null);
    if (change.amount === null) return unavailable;
    return comparisonChange(change);
  }

  function renderRow([label, format, className, help], rowId) {
    const row = element("tr", "", className);
    const title = element("th", label);
    title.scope = "row";
    if (help) title.append(...comparisonInfo(label, help, "comparison-help-" + rowId));
    row.append(title);
    for (const item of entries) {
      const cell = element("td", "", item.entry.year === activeYear ? "current" : "");
      const result = format(item);
      if (typeof result === "string") {
        cell.textContent = result;
      } else {
        const value = element("span", result.value, result.tone);
        if (result.description) {
          value.title = result.description;
          value.append(element("span", " · " + result.description, "visually-hidden"));
        }
        cell.append(value);
        if (result.note) cell.append(element("span", result.note, "comparison-note"));
      }
      row.append(cell);
    }
    return row;
  }

  $("comparison-body").replaceChildren(...rows.map((row, index) => renderRow(row, "summary-" + index)));
}

function renderComparisonInfo(view) {
  const info = $("comparison-general-info");
  const context = comparisonMode + "-" + view;
  if (info.dataset.context === context) return;

  const help = [
    ["Importes", "Un campo vacío queda pendiente. Un cero cuenta como importe registrado."],
    ["Periodos", "Las nóminas de un mismo mes se suman. Cada paga extra es opcional y cuenta como un periodo aparte."],
  ];
  if (view === "deductions") {
    help.push(["Deducciones totales", "Se resta el neto del bruto de las nóminas con ambos importes. El porcentaje se calcula sobre el bruto de esas nóminas."]);
    if (comparisonMode === "graph") {
      help.push(["Unidad", "Elige en la leyenda entre el porcentaje del bruto y el importe total en euros."]);
    }
  } else if (comparisonMode === "graph") {
    if (view === "summary") {
      help.push(
        ["Totales por año", "Las líneas continuas muestran el bruto y el neto registrados."],
        ["Previsión bruta", "La línea discontinua muestra el importe anual previsto."],
      );
    } else {
      help.push(
        ["Leyenda", "Pulsa un año para mostrar u ocultar su línea."],
        ["Tramos punteados", "Indican que faltan datos entre dos puntos."],
      );
    }
  } else if (view === "summary") {
    help.push(
      ["Parcial", "Falta completar el bruto o el neto de algún mes. Las pagas extra quedan fuera de esta comprobación. En las variaciones, pueden faltar datos en cualquiera de los dos años comparados."],
      ["Extrapolación", "Los importes extrapolados se suman a los totales y quedan fuera de la cobertura."],
    );
  } else {
    help.push(["Extrapolación", "Las cifras en morado incluyen importes extrapolados."]);
  }
  info.replaceChildren(...comparisonInfo("Comparativa anual", help, "comparison-help-general"));
  info.dataset.context = context;
}

function comparisonInfo(label, help, id) {
  const button = element("button", "", "comparison-info");
  button.type = "button";
  button.setAttribute("aria-label", "Información sobre " + label.toLowerCase());
  button.setAttribute("aria-describedby", id);
  button.append(comparisonIcon("#icon-info"));
  const tooltip = element("span", "", "comparison-tooltip");
  tooltip.id = id;
  tooltip.setAttribute("role", "tooltip");
  tooltip.append(element("strong", label, "comparison-tooltip-title"));
  for (const [heading, text] of help) {
    const line = element("span", "", "comparison-tooltip-line");
    line.append(element("strong", heading), element("span", " " + text));
    tooltip.append(line);
  }
  return [button, tooltip];
}

function comparisonCoverage({ gross, net }) {
  function coverageText({ months, extras }) {
    return months + "/" + Salary.months.length + (extras ? " (+" + extras + ")" : "");
  }

  const grossText = coverageText(gross);
  const netText = coverageText(net);
  if (grossText !== netText) return {
    value: "Bruto · " + grossText,
    note: "Neto · " + netText,
  };
  if (gross.pending && net.pending) return { value: grossText, note: "Bruto y neto pendientes" };
  if (gross.pending) return { value: grossText, note: "Bruto pendiente" };
  if (net.pending) return { value: grossText, note: "Neto pendiente" };
  return grossText;
}

function comparisonChange({ amount, rate: ratio }) {
  const formattedAmount = signed(amount, money);
  return {
    value: ratio === null ? formattedAmount : signed(ratio, rate),
    note: ratio === null ? "" : formattedAmount,
    tone: signClass(amount),
  };
}

function comparisonForecast(forecast, summary) {
  if (summary.variance.amount === null) return unavailable;
  if (summary.monthlyComplete.gross) return comparisonChange(summary.variance);
  if (forecast === 0) return { value: unavailable, note: "Previsión de 0 €" };
  return { value: rate(summary.gross / forecast), note: "del bruto previsto" };
}

function comparisonYears() {
  return selectedComparisonYears ?? new Set(sortedYears().slice(-2).map(entry => entry.year));
}

function renderComparisonGraph(entries, view) {
  let series;
  let description;
  let formatAxis;
  const isDeductions = view === "deductions";
  const deductionAmountMode = isDeductions && $("deduction-chart-euros").checked;
  const annual = view === "summary" || isDeductions;
  const extrapolatedYears = new Set(entries.filter(({ summary }) => summary.hasExtrapolation).map(({ entry }) => entry.year));
  const labels = annual
    ? entries.map(({ entry }) => ({
      short: String(entry.year),
      full: String(entry.year) + (extrapolatedYears.has(entry.year) ? " (con extrapolación)" : ""),
      mark: extrapolatedYears.has(entry.year) ? comparisonYearMarks.extrapolation : null,
    }))
    : Salary.periods.map((period, index) => ({
      short: index === 6 ? "☀️" : index === 13 ? "❄️" : period.slice(0, 3),
      full: period,
    }));

  if (isDeductions) {
    series = [{
      label: deductionAmountMode ? "Deducciones totales" : "Deducciones sobre el bruto",
      color: "#824595",
      values: entries.map(({ summary }) => {
        if (deductionAmountMode) return summary.deductions;
        return summary.deductionRate === null ? null : Math.round(summary.deductionRate * 10_000);
      }),
      pointLabel: index => {
        const { summary } = entries[index];
        const amount = money(summary.deductions);
        if (summary.deductionRate === null) return amount;
        const percentage = rate(summary.deductionRate);
        return deductionAmountMode ? amount + " · " + percentage : percentage + " · " + amount;
      },
    }];
    if (!deductionAmountMode) formatAxis = basisPoints => rate(basisPoints / 10_000);
    description = deductionAmountMode
      ? "Deducciones totales por año en euros."
      : "Deducciones totales por año, como porcentaje del bruto de las nóminas con ambos importes registrados.";
  } else if (view === "summary") {
    series = [
      { label: "Bruto registrado", color: "#32658b", values: entries.map(({ summary }) => summary.gross) },
      { label: "Neto registrado", color: "#23734b", values: entries.map(({ summary }) => summary.net) },
      { label: "Previsión bruta", color: "#a25818", dashed: true, values: entries.map(({ entry }) => entry.forecast) },
    ];
    description = "Bruto, neto y previsión por año. Los importes exactos están en la tabla de comparativa.";
  } else {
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
  const graph = ComparisonChart.chart(labels, visible, description, region.clientWidth, formatAxis);
  key.hidden = isDeductions || (!graph && annual);
  $("deduction-chart-key").hidden = !isDeductions;
  renderComparisonYearLegend(extrapolatedYears.size > 0 && (!annual || Boolean(graph)));
  const legendSeries = isDeductions ? [] : series;
  key.replaceChildren(...legendSeries.map(item => {
    const extrapolated = extrapolatedYears.has(item.year);
    const label = item.year === undefined
      ? element("span")
      : element("button", "", "secondary comparison-legend-button");
    if (item.year !== undefined) {
      label.type = "button";
      label.dataset.comparisonYear = item.year;
      label.setAttribute("aria-label", "Mostrar " + item.year + " en la gráfica" + (extrapolated ? " (con extrapolación)" : ""));
      label.setAttribute("aria-pressed", String(selectedYears.has(item.year)));
    }
    const swatch = element("i", "", "comparison-swatch");
    swatch.setAttribute("aria-hidden", "true");
    swatch.style.color = item.color;
    label.append(swatch, element("span", item.label));
    if (extrapolated) label.append(comparisonYearMark(comparisonYearMarks.extrapolation));
    return label;
  }));
  let message = visible.length ? "No hay importes registrados en los años visibles." : "Selecciona un año para mostrarlo en la gráfica.";
  if (isDeductions) {
    message = deductionAmountMode
      ? "Aún no hay datos para calcular el importe de las deducciones."
      : "Aún no hay datos para calcular el porcentaje de deducciones.";
  }
  region.replaceChildren(graph ?? element("p", message, "chart-empty"));
  region.tabIndex = graph ? 0 : -1;
}

function renderResults() {
  const entries = sortedYears().map(entry => ({ entry, summary: Salary.summarize(entry) }));
  renderSummary(entries.find(({ entry }) => entry.year === activeYear).summary);
  renderChart(entries);
  renderCompanies();
  renderComparison(entries);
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
    return reject(isForecast ? "Introduce una previsión válida de cero o más euros." : "Introduce un importe válido en euros, con un máximo de dos decimales.");
  }
  try {
    if (isForecast) selected().forecast = cents;
    else updatePaycheckInput(input, cents);
  } catch (error) {
    return reject(error.message);
  }
  input.value = amountText(cents);
  input.removeAttribute("aria-invalid");
  save();
  renderResults();
  return true;

  function reject(message) {
    if (isForecast) input.setAttribute("aria-invalid", "true");
    else restoreAmount(input, paycheckFor(input)[input.dataset.field]);
    showStatus(message, true);
    return false;
  }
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
$("deduction-chart-key").addEventListener("change", refreshComparison);
window.addEventListener("resize", () => {
  if (comparisonMode === "graph") refreshComparison();
});
$("comparison-mode").addEventListener("click", event => {
  comparisonMode = comparisonMode === "table" ? "graph" : "table";
  event.currentTarget.setAttribute("aria-checked", String(comparisonMode === "graph"));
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
    input.title = Salary.sourceLabel(input.value) || unavailable;
  }
  save();
  renderCompanies();
  if (input.dataset.field === "source") refreshComparison();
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
    const cells = changes.map(({ row, field, amount }) => ({
      cell: $("ledger").querySelector('[data-line="' + row + '"][data-field="' + field + '"]'),
      amount,
    }));
    Salary.applyPaycheckChanges(selected(), cells.map(({ cell, amount }) => paycheckChange(cell, amount)));
    for (const { cell, amount } of cells) {
      cell.value = amountText(amount);
      cell.removeAttribute("aria-invalid");
    }
    save(changes.length + " celdas actualizadas.");
    renderResults();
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
  $("toggle-demo").setAttribute("aria-checked", String(demo));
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
  const entry = years.find(item => item.year === year);
  if (!entry) return;
  const remove = () => {
    years.splice(years.indexOf(entry), 1);
    selectedComparisonYears?.delete(year);
    if (!years.length) years.push(Salary.newYear(currentYear, "", Salary.defaultConcept(catalog)));
    if (activeYear === year) activeYear = Math.max(...years.map(entry => entry.year));
    render();
    save("Año " + year + " eliminado.");
    focusActiveYear();
  };
  if (entry.payments.some(payment => payment.gross !== null || payment.net !== null)) {
    confirmAction("Eliminar " + year, "Se eliminarán todos los datos de este año, incluidas las nóminas y la previsión.", "Eliminar año", remove);
  } else {
    remove();
  }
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
  const changes = [];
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
        changes.push({ row, part: 0, field, value: amount });
      }
    }
    if (company && !Salary.paycheckCompany(year, entry)) {
      changes.push({ row, part: 0, field: "company", value: company });
    }
    if (source && !(entry.source ?? payment.source)) {
      changes.push({ row, part: 0, field: "source", value: source });
    }
  }
  if (!changes.length) {
    $("fill-error").textContent = "No hay campos vacíos para los datos indicados en el intervalo.";
    return;
  }
  try {
    Salary.applyPaycheckChanges(year, changes);
  } catch (error) {
    $("fill-error").textContent = error.message;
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
    confirmAction("Eliminar desglose", "Se eliminarán los importes, la empresa y el concepto de este desglose.", "Eliminar desglose", remove);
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
    if (!companies && Salary.isFixedConcept(name)) {
      actions.append(element("span", "Fijo", "catalog-fixed-concept"));
      row.insertCell().append(actions);
      return row;
    }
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
    if (kind === "concept" && Salary.isFixedConcept(entries[Number(button.dataset.catalogIndex)])) return;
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
    if (!isCompany && Salary.isFixedConcept(prior)) return;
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

function isCurrentDataDialog(session) {
  return $("data-dialog").open && session === dataDialogSession;
}

$("open-data").addEventListener("click", async () => {
  const session = ++dataDialogSession;
  $("data-description").textContent = demo
    ? "Las copias contienen los datos del ejemplo que estás viendo."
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
  $("code-import-form").hidden = demo;
  $("download-template").download = backupFilename(Salary.csvVersion, "csv", "plantilla-historial-salarial");
  $("csv-import-form").reset();
  $("csv-import-error").textContent = "";
  $("csv-import-name").textContent = "";
  $("csv-import-submit").disabled = true;
  $("code-import-form").reset();
  $("code-import-error").textContent = "";
  $("code-import-submit").disabled = readingBackup;
  $("data-export-code").value = "";
  $("copy-data-code").disabled = true;
  $("copy-data-status").textContent = "Generando código…";
  $("data-dialog").showModal();
  try {
    const code = await Salary.encodeCopy(asBackup());
    if (!isCurrentDataDialog(session)) return;
    $("data-export-code").value = code;
    $("copy-data-code").disabled = false;
    $("copy-data-status").textContent = "";
  } catch {
    if (isCurrentDataDialog(session)) {
      $("copy-data-status").textContent = "No se pudo generar el código. Puedes descargar el CSV.";
    }
  }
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
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  return basename + "-v" + version + "-" + timestamp + "." + format;
}

$("copy-data-code").addEventListener("click", async () => {
  const session = dataDialogSession;
  const output = $("data-export-code");
  $("copy-data-code").disabled = true;
  try {
    await navigator.clipboard.writeText(output.value);
    if (!isCurrentDataDialog(session)) return;
    $("copy-data-status").textContent = "Código copiado";
    setTimeout(() => {
      if (!isCurrentDataDialog(session)) return;
      $("copy-data-status").textContent = "";
      $("copy-data-code").disabled = false;
    }, 2000);
  } catch {
    if (!isCurrentDataDialog(session)) return;
    $("copy-data-code").disabled = false;
    output.focus();
    output.select();
    $("copy-data-status").textContent = "Copia el código seleccionado.";
  }
});
$("download-csv").addEventListener("click", () => {
  download(Salary.toCsv(asBackup()), backupFilename(Salary.csvVersion, "csv"), "text/csv;charset=utf-8");
});

function reviewImport(data, format) {
  const imported = Salary.validateBackup(data, { enforcePaycheckLimits: true });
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

function updateDataImportButtons() {
  $("csv-import-submit").disabled = readingBackup || !$("csv-import-file").files.length;
  $("code-import-submit").disabled = readingBackup;
}

async function reviewDataImport(read, format, errorField, isUnchanged) {
  if (demo || readingBackup) return;
  const session = dataDialogSession;
  readingBackup = true;
  updateDataImportButtons();
  errorField.textContent = "";
  try {
    const data = await read();
    if (!isCurrentDataDialog(session) || !isUnchanged()) return;
    reviewImport(data, format);
  } catch (error) {
    if (isCurrentDataDialog(session) && isUnchanged()) errorField.textContent = error.message;
  } finally {
    readingBackup = false;
    updateDataImportButtons();
  }
}

$("csv-import-pick").addEventListener("click", () => $("csv-import-file").click());
$("csv-import-file").addEventListener("change", () => {
  $("csv-import-name").textContent = $("csv-import-file").files[0]?.name ?? "";
  $("csv-import-error").textContent = "";
  updateDataImportButtons();
});
$("csv-import-form").addEventListener("submit", event => {
  event.preventDefault();
  const input = $("csv-import-file");
  const file = input.files[0];
  if (!file) return;
  return reviewDataImport(async () => {
    if (file.size > 8 * 1024 * 1024) throw new Error("El archivo debe ocupar 8 MB o menos.");
    return Salary.fromCsv(await file.text());
  }, "CSV", $("csv-import-error"), () => input.files[0] === file);
});

$("data-import-code").addEventListener("input", () => { $("code-import-error").textContent = ""; });
$("code-import-form").addEventListener("submit", event => {
  event.preventDefault();
  const input = $("data-import-code");
  const code = input.value;
  if (!code.trim()) return;
  return reviewDataImport(async () => {
    try {
      return await Salary.decodeCopy(code);
    } catch {
      throw new Error("El código es inválido, está incompleto o no corresponde al historial salarial.");
    }
  }, "Código", $("code-import-error"), () => input.value === code);
});

render();
