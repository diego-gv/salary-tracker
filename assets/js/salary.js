"use strict";

const Salary = (() => {
  const periods = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Extra ☀️",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre", "Extra ❄️",
  ];
  const months = periods.map((_, index) => index).filter(index => index !== 6 && index !== 13);
  const amountFields = ["gross", "net"];
  const sources = {
    payslip: "Nómina",
    bank: "Banco",
    estimate: "Extrapolación",
    erte: "ERTE / ajuste",
  };
  const fixedConcepts = [sources.payslip, sources.estimate];
  const maxAmount = 99_999_999_999;
  const maxPaycheckAmount = 999_999;
  const exampleCompanies = [
    { name: "Google", logo: "assets/companies/google.svg" },
    { name: "Amazon", logo: "assets/companies/amazon.svg" },
    { name: "Netflix", logo: "assets/companies/netflix.svg" },
  ];
  const numberFormat = new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function parseAmount(input) {
    const value = input.trim().replace(/\s*€$/, "").replace(/^−/, "-");
    if (value === "") return null;
    let normalized = value;
    if (/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) {
      normalized = value.replaceAll(".", "").replace(",", ".");
    } else if (/^-?\d{1,3}(?: \d{3})+(?:,\d{1,2})?$/.test(value.replace(/[\u00a0\u202f]/g, " "))) {
      normalized = value.replace(/[ \u00a0\u202f]/g, "").replace(",", ".");
    } else if (/^-?\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(value)) {
      normalized = value.replaceAll(",", "");
    } else if (!/^-?\d+\.\d{1,2}$/.test(value)) {
      return NaN;
    }
    const cents = Math.round(Number(normalized) * 100);
    return Math.abs(cents) <= maxAmount ? cents || 0 : NaN;
  }

  function newYear(year, company = "", source = "payslip") {
    return {
      year,
      company,
      forecast: null,
      payments: periods.map(() => ({ gross: null, net: null, company: "", source })),
    };
  }

  function lastAddableYear(date = new Date()) {
    return Math.min(9999, date.getFullYear() + (date.getMonth() >= 9 ? 1 : 0));
  }

  function sourceLabel(source) {
    return Object.hasOwn(sources, source) ? sources[source] : source.slice("custom:".length);
  }

  function conceptCode(name) {
    if (name === sources.payslip) return "payslip";
    if (name === sources.estimate) return "estimate";
    return "custom:" + name;
  }

  function isFixedConcept(name) {
    return fixedConcepts.includes(name);
  }

  function defaultConcept(catalog) {
    return catalog.origins.includes(sources.payslip) ? "payslip" : "";
  }

  function isSource(source) {
    return typeof source === "string" && (source === "" || Object.hasOwn(sources, source)
      || (source.startsWith("custom:") && source.length <= 127 && !!sourceLabel(source).trim()));
  }

  function readCatalog(data) {
    const defaultCompanies = [{ ...exampleCompanies[0] }];
    if (data.catalog === undefined) return { companies: defaultCompanies, origins: [...fixedConcepts] };
    const { companies, origins } = data.catalog ?? {};
    const isName = name => typeof name === "string" && name.length <= 120 && !!name.trim();
    const isLogo = logo => typeof logo === "string" && logo.length <= 70_000
      && (logo === "" || exampleCompanies.some(company => company.logo === logo)
        || /^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i.test(logo));
    if (!Array.isArray(companies) || !companies.every(entry => isName(entry?.name) && isLogo(entry.logo))
      || !Array.isArray(origins) || !origins.every(isName)) {
      throw new Error("El catálogo contiene empresas, logos o conceptos no válidos.");
    }
    return { companies, origins: origins.concat(fixedConcepts.filter(name => !origins.includes(name))) };
  }

  function renameCompany(years, previous, name) {
    for (const year of years) {
      if (year.company === previous) year.company = name;
      for (const payment of year.payments) {
        if (payment.company === previous) payment.company = name;
        for (const entry of payment.allocations ?? []) {
          if (entry.company === previous) entry.company = name;
        }
      }
    }
  }

  function renameConcept(years, previous, name) {
    if (isFixedConcept(previous)) return;
    for (const year of years) {
      for (const payment of year.payments) {
        if (sourceLabel(payment.source) === previous) payment.source = conceptCode(name);
        for (const entry of payment.allocations ?? []) {
          if (entry.source !== undefined && sourceLabel(entry.source) === previous) entry.source = conceptCode(name);
        }
      }
    }
  }

  function retireConcept(years, name) {
    if (isFixedConcept(name)) return;
    for (const year of years) {
      for (const payment of year.payments) {
        for (const entry of [...(payment.allocations ?? []), payment]) {
          if (entry.gross === null && entry.net === null && sourceLabel(entry.source ?? payment.source) === name) {
            entry.source = "";
          }
        }
      }
    }
  }

  function validateBackup(data, { enforcePaycheckLimits = false } = {}) {
    const isText = (value, limit) => typeof value === "string" && value.length <= limit;
    if (data?.version !== 1 || !Array.isArray(data.years) || !data.years.length || data.years.length > 200) {
      throw new Error("La copia debe contener entre 1 y 200 años en el formato del historial salarial.");
    }
    const seen = new Set();
    for (const year of data.years) {
      if (!Number.isInteger(year?.year) || year.year < 1900 || year.year > 9999
        || seen.has(year.year) || !isText(year.company, 120)
        || !isAmount(year.forecast) || year.forecast < 0
        || !Array.isArray(year.payments) || year.payments.length !== periods.length) {
        throw new Error("Hay años duplicados o datos anuales que no son válidos.");
      }
      seen.add(year.year);
      for (const [row, payment] of year.payments.entries()) {
        if (!payment || !isAmount(payment.gross, payment.allocations) || !isAmount(payment.net, payment.allocations)
          || !isCompany(payment.company) || !isSource(payment.source)) {
          throw new Error("Hay datos de nómina que no son válidos.");
        }
        if (payment.allocations !== undefined && !validAllocations(payment)) {
          throw new Error("Hay repartos de nóminas que no coinciden con los totales del periodo.");
        }
        if (enforcePaycheckLimits) validatePaycheckAmounts(year.year, row, payment, amountFields);
      }
    }
    return data.years.map(({ year, company, forecast, payments }) => ({
      year, company, forecast, payments: payments.map(({ gross, net, company, source, allocations }) => ({
        gross, net, company, source,
        ...(allocations && { allocations: allocations.map(({ gross, net, company, source }) => ({
          gross, net, company, ...(source !== undefined && { source }),
        })) }),
      })),
    }));
  }

  function isAmount(value, aggregated = false) {
    return value === null || (Number.isSafeInteger(value) && (aggregated || Math.abs(value) <= maxAmount));
  }

  function isCompany(value) {
    return value === null || (typeof value === "string" && value.length <= 120);
  }

  function total(values) {
    const registered = values.filter(value => value !== null);
    return registered.length ? registered.reduce((sum, value) => sum + value, 0) : null;
  }

  function validAllocations(payment) {
    const { allocations } = payment;
    return Array.isArray(allocations) && allocations.length >= 2
      && allocations.every(allocation => allocation && isCompany(allocation.company)
        && (allocation.source === undefined || isSource(allocation.source))
        && amountFields.every(field => isAmount(allocation[field])))
      && amountFields.every(field => total(allocations.map(allocation => allocation[field])) === payment[field]);
  }

  function updatePaycheck(payment, index, field, value) {
    if (!payment.allocations) {
      payment[field] = value;
      return;
    }
    payment.allocations[index][field] = value;
    if (amountFields.includes(field)) {
      payment[field] = total(payment.allocations.map(allocation => allocation[field]));
    }
  }

  function validatePaycheckAmounts(year, row, payment, fields) {
    const paychecks = payment.allocations ?? [payment];
    for (const field of fields) {
      const label = field === "gross" ? "bruto" : "neto";
      const period = periods[row] + " de " + year;
      if (paychecks.some(entry => entry[field] < 0 || entry[field] > maxPaycheckAmount)) {
        throw new Error(period + ": el " + label + " de cada nómina debe estar entre 0,00 y 9.999,99 €.");
      }
      if (months.includes(row) && payment[field] > maxPaycheckAmount) {
        throw new Error(period + ": el total " + label + " del mes debe estar entre 0,00 y 9.999,99 €.");
      }
    }
  }

  function applyPaycheckChanges(year, changes) {
    const pending = new Map();
    for (const { row, part, field, value } of changes) {
      if (!pending.has(row)) {
        const payment = year.payments[row];
        const copy = { ...payment };
        if (payment.allocations) copy.allocations = payment.allocations.map(entry => ({ ...entry }));
        pending.set(row, { payment: copy, fields: new Set() });
      }
      const { payment, fields } = pending.get(row);
      updatePaycheck(payment, part, field, value);
      if (amountFields.includes(field)) fields.add(field);
    }
    for (const [row, { payment, fields }] of pending) {
      validatePaycheckAmounts(year.year, row, payment, fields);
    }
    for (const [row, { payment }] of pending) Object.assign(year.payments[row], payment);
  }

  function addPaycheck(payment, source = "payslip") {
    payment.allocations ??= [
      { gross: payment.gross, net: payment.net, company: payment.company, source: payment.source },
    ];
    return payment.allocations.push({ gross: null, net: null, company: "", source }) - 1;
  }

  function removePaycheck(payment, index) {
    const remaining = payment.allocations;
    remaining.splice(index, 1);
    if (remaining.length === 1) {
      const [first] = remaining;
      Object.assign(payment, first, { source: first.source ?? payment.source });
      delete payment.allocations;
      return;
    }
    for (const field of amountFields) payment[field] = total(remaining.map(entry => entry[field]));
  }

  function attributedPayments(year, payment) {
    return (payment.allocations ?? [payment]).map(entry => ({
      ...entry, company: paycheckCompany(year, entry), source: entry.source ?? payment.source,
    }));
  }

  function paycheckCompany(year, entry) {
    return entry.company === "" ? year.company : entry.company ?? "";
  }

  function change(value, reference) {
    if (value === null || reference === null) return { amount: null, rate: null };
    return {
      amount: value - reference,
      rate: reference === 0 ? null : (value - reference) / Math.abs(reference),
    };
  }

  function summarize(year) {
    const grossValues = year.payments.map(payment => payment.gross);
    const netValues = year.payments.map(payment => payment.net);
    const gross = total(grossValues);
    const net = total(netValues);
    const grossCount = grossValues.filter(value => value !== null).length;
    const netCount = netValues.filter(value => value !== null).length;
    const paychecksByPeriod = year.payments.map(payment => (payment.allocations ?? [payment]).map(entry => ({
      gross: entry.gross,
      net: entry.net,
      extrapolated: sourceLabel(entry.source ?? payment.source) === sources.estimate,
    })));
    const paychecks = paychecksByPeriod.flat();
    const hasExtrapolation = paychecks.some(entry => entry.extrapolated);
    const monthlyPaychecks = months.map(index => paychecksByPeriod[index]
      .filter(entry => entry.gross !== null || entry.net !== null));
    const recordedByPeriod = paychecksByPeriod.map(entries => entries.filter(entry => !entry.extrapolated));
    const recordedPaychecks = recordedByPeriod.flat();
    const paired = paychecks.filter(payment => payment.gross !== null && payment.net !== null);
    const pairedGross = total(paired.map(payment => payment.gross));
    const pairedNet = total(paired.map(payment => payment.net));
    const deductions = pairedGross === null ? null : pairedGross - pairedNet;
    return {
      gross, net, grossCount, netCount, pairedCount: paired.length, deductions, hasExtrapolation,
      deductionRate: pairedGross > 0 ? deductions / pairedGross : null,
      variance: change(gross, year.forecast),
      avgGross: grossCount ? Math.round(gross / grossCount) : null,
      avgNet: netCount ? Math.round(net / netCount) : null,
      extrapolatedPeriods: paychecksByPeriod.map(entries => ({
        gross: entries.some(entry => entry.extrapolated && entry.gross !== null),
        net: entries.some(entry => entry.extrapolated && entry.net !== null),
      })),
      monthlyComplete: {
        gross: monthsComplete("gross"),
        net: monthsComplete("net"),
      },
      coverage: {
        gross: coverage("gross", "net"),
        net: coverage("net", "gross"),
      },
    };

    function monthsComplete(field) {
      return monthlyPaychecks.every(entries => entries.length > 0 && entries.every(entry => entry[field] !== null));
    }

    function coverage(field, otherField) {
      const covered = recordedByPeriod.map(entries => entries.some(entry => entry[field] !== null));
      const monthCount = months.filter(index => covered[index]).length;
      return {
        months: monthCount,
        extras: covered.filter(Boolean).length - monthCount,
        pending: recordedPaychecks.some(payment => payment[field] === null && payment[otherField] !== null),
      };
    }
  }

  function byCompany(year) {
    const groups = new Map();
    for (const payment of year.payments) {
      for (const entry of attributedPayments(year, payment)) {
        if (entry.gross === null && entry.net === null) continue;
        if (!groups.has(entry.company)) groups.set(entry.company, []);
        groups.get(entry.company).push(entry);
      }
    }
    return Array.from(groups, ([name, payments]) => ({
      name, gross: total(payments.map(payment => payment.gross)), net: total(payments.map(payment => payment.net)),
    }));
  }

  function pasteAmounts(text, row, field, rowCount = periods.length) {
    const lines = text.split(/\r\n|\n|\r/);
    if (lines.at(-1) === "") lines.pop();
    const columns = field === "gross" ? ["gross", "net"] : ["net"];
    if (row + lines.length > rowCount) throw new Error("El bloque supera las filas disponibles de este año.");
    return lines.flatMap((line, offset) => {
      const values = line.split("\t");
      if (values.length > columns.length) throw new Error("No caben todas las columnas. Para pegar bruto y neto, empieza en Bruto.");
      return values.map((value, index) => {
        const amount = parseAmount(value);
        if (Number.isNaN(amount)) throw new Error("El bloque contiene algún importe no válido. Revisa los datos y vuelve a pegarlo.");
        return { row: row + offset, field: columns[index], amount };
      });
    });
  }

  function demoYears() {
    const [firstCompany, secondCompany, thirdCompany] = exampleCompanies.map(company => company.name);
    const years = [
      [2018, firstCompany, 1500, 1264.82, 21000, 1360.50],
      [2019, firstCompany, 1600, 1337.56, 22400, 1442.40],
      [2020, firstCompany, 1700, 1405.31, 23800, 1518.10],
      [2021, secondCompany, 2350, 1830.64, 26700],
      [2022, secondCompany, 2475, 1910.48, 29700],
      [2023, secondCompany, 2625, 2006.19, 31500],
      [2024, secondCompany, 2800, 2125.77, 34500],
      [2025, thirdCompany, 3000, 2250.36, 37000],
      [2026, thirdCompany, 3375, 2482.51, 42000],
    ].map(([year, company, gross, net, forecast, extraNet]) => {
      const entry = newYear(year, company);
      entry.forecast = forecast * 100;
      for (const [index, payment] of entry.payments.entries()) {
        if (months.includes(index)) {
          Object.assign(payment, { gross: gross * 100, net: Math.round(net * 100) });
        } else if (extraNet !== undefined) {
          Object.assign(payment, { gross: gross * 100, net: Math.round(extraNet * 100) });
        }
      }
      return entry;
    });

    const year2020 = years.find(entry => entry.year === 2020);
    Object.assign(year2020.payments[months[3]], {
      gross: 112_000, net: 102_854, source: "erte",
    });
    Object.assign(year2020.payments[months[4]], {
      gross: 118_000, net: 107_238, source: "estimate",
    });
    const year2021 = years.find(entry => entry.year === 2021);
    for (const index of months.slice(0, 6)) {
      Object.assign(year2021.payments[index], { gross: 180_000, net: 147_420, company: firstCompany });
    }
    Object.assign(year2021.payments[6], { gross: 180_000, net: 159_660, company: firstCompany });
    Object.assign(year2021.payments[months[6]], {
      allocations: [
        { company: firstCompany, gross: 80_000, net: 65_000 },
        { company: secondCompany, gross: 155_000, net: 118_064 },
      ],
    });

    const year2023 = years.find(entry => entry.year === 2023);
    year2023.payments[months[8]].source = "bank";
    const year2024 = years.find(entry => entry.year === 2024);
    Object.assign(year2024.payments[months[2]], { gross: 400_000, net: 299_256 });
    const year2025 = years.find(entry => entry.year === 2025);
    for (const index of months.slice(6)) {
      Object.assign(year2025.payments[index], { gross: 320_000, net: 237_048 });
    }
    const year2026 = years.find(entry => entry.year === 2026);
    Object.assign(year2026.payments[months[2]], { gross: 537_500, net: 390_026 });
    return years;
  }

  function demoCatalog() {
    return { companies: exampleCompanies.map(company => ({ ...company })), origins: [...fixedConcepts] };
  }

  // Bundled SVG bytes let a CSV include logos even when the page is opened as a local file.
  const embeddedCompanyLogos = {
    "assets/companies/google.svg": "PCEtLSBHb29nbGUgRywgZnJvbSB0aGUgbG9jYWxseSBpbnN0YWxsZWQgVmlzdWFsIFN0dWRpbyBDb2RlIGFzc2V0cy4gLS0+Cjxzdmcgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiB2aWV3Qm94PSIwIDAgMTYgMTYiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTE1LjY4IDguMTgyYzAtLjU2Ny0uMDUtMS4xMTMtLjE0NS0xLjYzN0g4VjkuNjRoNC4zMDVhMy42OCAzLjY4IDAgMCAxLTEuNTk2IDIuNDE1djIuMDA3aDIuNTg2YzEuNTEyLTEuMzkzIDIuMzg1LTMuNDQ0IDIuMzg1LTUuODhaIiBmaWxsPSIjNDI4NUY0Ii8+PHBhdGggZD0iTTggMTZjMi4xNiAwIDMuOTctLjcxNiA1LjI5NC0xLjkzOGwtMi41ODUtMi4wMDdjLS43MTYuNDgtMS42MzMuNzYzLTIuNzA5Ljc2My0yLjA4NCAwLTMuODQ3LTEuNDA3LTQuNDc2LTMuMjk4SC44NXYyLjA3M0E3Ljk5NyA3Ljk5NyAwIDAgMCA4IDE2WiIgZmlsbD0iIzM0QTg1MyIvPjxwYXRoIGQ9Ik0zLjUyNCA5LjUyYy0uMTYtLjQ4LS4yNTEtLjk5My0uMjUxLTEuNTJzLjA5LTEuMDQuMjUtMS41MlY0LjQwN0guODUyQTcuOTk4IDcuOTk4IDAgMCAwIDAgOGMwIDEuMjkuMzEgMi41MTMuODUgMy41OTNMMy41MjUgOS41MloiIGZpbGw9IiNGQkJDMDQiLz48cGF0aCBkPSJNOCAzLjE4MmMxLjE3NCAwIDIuMjI5LjQwMyAzLjA1OCAxLjE5NmwyLjI5NS0yLjI5NEMxMS45NjcuNzkzIDEwLjE1NiAwIDggMEE3Ljk5NyA3Ljk5NyAwIDAgMCAuODUgNC40MDdMMy41MjUgNi40OEM0LjE1MyA0LjU5IDUuOTE2IDMuMTgyIDggMy4xODJaIiBmaWxsPSIjRTk0MjM1Ii8+PC9zdmc+Cg==",
    "assets/companies/amazon.svg": "PCEtLSBGcm9tIFNpbXBsZSBJY29ucyB2MTEuMTAuMC4gLS0+Cjxzdmcgcm9sZT0iaW1nIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHRpdGxlPkFtYXpvbjwvdGl0bGU+PHBhdGggZmlsbD0iIzI1MkYzRSIgZD0iTS4wNDUgMTguMDJjLjA3Mi0uMTE2LjE4Ny0uMTI0LjM0OC0uMDIyIDMuNjM2IDIuMTEgNy41OTQgMy4xNjYgMTEuODcgMy4xNjYgMi44NTIgMCA1LjY2OC0uNTMzIDguNDQ3LTEuNTk1bC4zMTUtLjE0Yy4xMzgtLjA2LjIzNC0uMS4yOTMtLjEzLjIyNi0uMDg4LjM5LS4wNDYuNTI1LjEzLjEyLjE3NC4wOS4zMzYtLjEyLjQ4LS4yNTYuMTktLjYuNDEtMS4wMDYuNjU0LTEuMjQ0Ljc0My0yLjY0IDEuMzE2LTQuMTg1IDEuNzI2YTE3LjYxNyAxNy42MTcgMCAwMS0xMC45NTEtLjU3NyAxNy44OCAxNy44OCAwIDAxLTUuNDMtMy4zNWMtLjEtLjA3NC0uMTUxLS4xNS0uMTUxLS4yMiAwLS4wNDcuMDIxLS4wOS4wNTEtLjEzem02LjU2NS02LjIxOGMwLTEuMDA1LjI0Ny0xLjg2My43NDMtMi41NzcuNDk1LS43MSAxLjE3LTEuMjUgMi4wNC0xLjYxNS43OTYtLjMzNSAxLjc1Ni0uNTc1IDIuOTEyLS43Mi4zOS0uMDQ2IDEuMDMzLS4xMDMgMS45Mi0uMTc0di0uMzdjMC0uOTMtLjEwNS0xLjU1OC0uMy0xLjg3NS0uMzAyLS40My0uNzgtLjY1LTEuNDQtLjY1aC0uMTgyYy0uNDguMDQ2LS44OTYuMTk2LTEuMjQ2LjQ2LS4zNS4yNy0uNTc1LjYzLS42NzUgMS4wOTYtLjA2LjMtLjIwNi40NjUtLjQzNS41MWwtMi41Mi0uMzE1Yy0uMjQ4LS4wNi0uMzcyLS4xOC0uMzcyLS4zOSAwLS4wNDYuMDA3LS4wOS4wMjItLjE1LjI0Ny0xLjI5Ljg1NS0yLjI1IDEuODItMi44OC45NzYtLjYxNiAyLjEtLjk3NSAzLjM5LTEuMDVoLjU0YzEuNjUgMCAyLjk1Ny40MzQgMy44ODggMS4yOS4xMzUuMTUuMjcuMy40MDUuNDguMTIuMTY1LjIyNC4zMTQuMjgzLjQ1LjA3NS4xMzQuMTUuMzMuMTk1LjU3LjA2LjI1NC4xMDUuNDIuMTM1LjUxLjAzLjEwNC4wNjIuMy4wNzYuNjE1LjAxLjMxMy4wMi40OTMuMDIuNTUzdjUuMjhjMCAuMzc2LjA2LjcyLjE2NSAxLjAzNi4xMDUuMzEzLjIxLjU0LjMxNS42NzRsLjUxLjY3NGMuMDkuMTM2LjEzNi4yNTYuMTM2LjM2IDAgLjEyLS4wNi4yMjYtLjE4LjMxNC0xLjIgMS4wNS0xLjg2IDEuNjItMS45NjMgMS43MS0uMTY1LjEzNS0uMzc1LjE1LS42My4wNDVhNi4wNjIgNi4wNjIgMCAwMS0uNTI2LS40OTZsLS4zMS0uMzQ3YTkuMzkxIDkuMzkxIDAgMDEtLjMxNy0uNDJsLS4zLS40MzVjLS44MS44ODYtMS42MDMgMS40NC0yLjQgMS42NjUtLjQ5NC4xNS0xLjA5My4yMjctMS44My4yMjctMS4xMSAwLTIuMDQtLjM0My0yLjc2LTEuMDM0LS43Mi0uNjktMS4wOC0xLjY2NS0xLjA4LTIuOTRsLS4wNS0uMDc2em0zLjc1My0uNDM4YzAgLjU2Ni4xNCAxLjAyLjQyNSAxLjM2NC4yODUuMzQuNjc1LjUxMiAxLjE1NS41MTIuMDQ1IDAgLjEwNi0uMDA3LjE5NS0uMDIuMDktLjAxNi4xMzQtLjAyMy4xNjYtLjAyMy42MTQtLjE2IDEuMDgtLjU1MyAxLjQyNC0xLjE3OC4xNjUtLjI4LjI4NS0uNTguMzYtLjkxLjA5LS4zMi4xMi0uNTkuMTM1LS44LjAxNS0uMTk1LjAxNS0uNTQuMDE1LTEuMDA1di0uNTRjLS44NCAwLTEuNDg0LjA2LTEuOTIuMTgtMS4yNzUuMzYtMS45MiAxLjE3LTEuOTIgMi40M2wtLjAzNS0uMDJ6bTkuMTYyIDcuMDI3Yy4wMy0uMDYuMDc1LS4xMS4xMzItLjE3LjM2Mi0uMjQzLjcxNC0uNDEgMS4wNS0uNWE4LjA5NCA4LjA5NCAwIDAxMS42MTItLjI0Yy4xNC0uMDEyLjI4IDAgLjQxLjAzLjY1LjA2IDEuMDUuMTY4IDEuMTcyLjMzLjA2My4wOS4wOTkuMjI4LjA5OS4zOXYuMTVjMCAuNTEtLjE0OSAxLjExLS40MjQgMS44LS4yNzguNjktLjY2NCAxLjI0OC0xLjE1NiAxLjY4LS4wNzMuMDYtLjE0LjA5LS4xOTcuMDktLjAzIDAtLjA2IDAtLjA5LS4wMTItLjA5LS4wNDQtLjEwNy0uMTItLjA2NC0uMjQuNTQtMS4yNi44MDYtMi4xNDMuODA2LTIuNjQgMC0uMTUtLjAzLS4yNy0uMDg3LS4zNDQtLjE0NS0uMTY2LS41NS0uMjU3LTEuMjI0LS4yNTctLjI0MyAwLS41MzMuMDE2LS44Ny4wNDYtLjM2My4wNDUtLjcuMDktMSAuMTM1LS4wOSAwLS4xNDgtLjAxNC0uMTgtLjA0NC0uMDMtLjAzLS4wMzYtLjA0Ny0uMDItLjA3NyAwLS4wMTcuMDA2LS4wMy4wMi0uMDYzdi0uMDZ6Ii8+PC9zdmc+Cg==",
    "assets/companies/netflix.svg": "PCEtLSBGcm9tIFNpbXBsZSBJY29ucyB2MTEuMTAuMC4gLS0+Cjxzdmcgcm9sZT0iaW1nIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHRpdGxlPk5ldGZsaXg8L3RpdGxlPjxwYXRoIGZpbGw9IiNFNTA5MTQiIGQ9Ik01LjM5OCAwdi4wMDZjMy4wMjggOC41NTYgNS4zNyAxNS4xNzUgOC4zNDggMjMuNTk2IDIuMzQ0LjA1OCA0Ljg1LjM5OCA0Ljg1NC4zOTgtMi44LTcuOTI0LTUuOTIzLTE2Ljc0Ny04LjQ4Ny0yNHptOC40ODkgMHY5LjYzTDE4LjYgMjIuOTUxYy0uMDQzLTcuODYtLjAwNC0xNS45MTMuMDAyLTIyLjk1ek01LjM5OCAxLjA1VjI0YzEuODczLS4yMjUgMi44MS0uMzEyIDQuNzE1LS4zOTh2LTkuMjJ6Ii8+PC9zdmc+Cg=="
  };

  const csvColumns = [
    "tipo", "año", "periodo",
    "empresa", "concepto", "bruto", "neto", "base64",
  ];
  const csvPeriods = periods.map((period, index) => {
    if (index === 6) return "Extra 1";
    if (index === 13) return "Extra 2";
    return period;
  });
  const csvVersion = 1;
  const excelFormula = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/;
  const copyPrefix = "ST1:";
  const maxCopyBytes = 8 * 1024 * 1024;

  async function encodeCopy(backup) {
    const blob = new Blob([JSON.stringify(backup)]);
    if (blob.size > maxCopyBytes) throw new Error("La copia es demasiado grande.");
    const compressed = blob.stream().pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
    if (bytes.length > maxCopyBytes) throw new Error("La copia es demasiado grande.");
    const chunks = [];
    for (let offset = 0; offset < bytes.length; offset += 32_768) {
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32_768)));
    }
    return copyPrefix + btoa(chunks.join(""));
  }

  async function decodeCopy(code) {
    const text = code.replace(/\s/g, "");
    if (!text.startsWith(copyPrefix) || text.length > copyPrefix.length + Math.ceil(maxCopyBytes / 3) * 4) {
      throw new Error("El formato del código no es válido.");
    }
    const bytes = Uint8Array.from(atob(text.slice(copyPrefix.length)), char => char.charCodeAt(0));
    if (bytes.length > maxCopyBytes) throw new Error("La copia es demasiado grande.");
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0;
    let json = "";
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        size += chunk.value.length;
        if (size > maxCopyBytes) throw new Error("La copia es demasiado grande.");
        json += decoder.decode(chunk.value, { stream: true });
      }
      return JSON.parse(json + decoder.decode());
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  function toCsv(backup) {
    const rows = [];
    const amount = cents => cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
    const add = row => rows.push(csvColumns.map(column => {
      const value = row[column] ?? "";
      if (typeof value !== "string" || value === "") return value;
      const safe = excelFormula.test(value.replace(/^'+/, "")) ? "'" + value : value;
      return /[;"\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
    }).join(";"));
    for (const year of backup.years) {
      add({ tipo: "año", año: year.year, empresa: year.company, bruto: amount(year.forecast) });
      for (const [index, payment] of year.payments.entries()) {
        for (const entry of payment.allocations ?? [payment]) {
          add({
            tipo: "nómina", año: year.year, periodo: csvPeriods[index],
            empresa: paycheckCompany(year, entry), concepto: sourceLabel(entry.source ?? payment.source),
            bruto: amount(entry.gross), neto: amount(entry.net),
          });
        }
      }
    }
    const catalog = readCatalog(backup);
    for (const { name, logo } of catalog.companies) {
      const base64 = logo ? embeddedCompanyLogos[logo] ?? logo.split(",")[1] : "";
      add({ tipo: "empresa", empresa: name, base64 });
    }
    for (const name of catalog.origins) add({ tipo: "concepto", concepto: name });
    return "\uFEFF" + [csvColumns.join(";"), ...rows].join("\r\n") + "\r\n";
  }

  function csvRows(text) {
    const input = text.replace(/^\uFEFF/, "");
    const delimiter = input.split(/[\r\n]/, 1)[0].includes(";") ? ";" : ",";
    const cell = new RegExp(`(?:"((?:[^"]|"")*)"|([^"\\r\\n${delimiter}]*))(${delimiter}|\\r\\n|\\n|\\r|$)`, "y");
    const rows = [];
    let row = [];
    let separator;
    do {
      const value = cell.exec(input);
      if (!value) throw new Error("CSV no válido en la fila " + (rows.length + 1) + ".");
      const content = value[1]?.replaceAll('""', '"') ?? value[2];
      row.push(content.startsWith("'") && excelFormula.test(content.replace(/^'+/, "")) ? content.slice(1) : content);
      separator = value[3];
      if (separator !== delimiter) {
        rows.push(row);
        row = [];
      }
    } while (cell.lastIndex < input.length || separator === delimiter);
    return rows;
  }

  function fromCsv(text) {
    const [header, ...records] = csvRows(text);
    const columns = header.map(name => name.trim().toLowerCase());
    if (columns.length !== csvColumns.length || !csvColumns.every(name => columns.includes(name))) {
      throw new Error("Las columnas del CSV deben coincidir con las de la plantilla del historial salarial.");
    }

    const years = new Map();
    const payrolls = [];
    const companies = new Map();
    const origins = new Set();

    for (const [index, values] of records.entries()) {
      if (values.every(value => !value.trim())) continue;
      const fail = message => { throw new Error("Fila " + (index + 2) + ": " + message); };
      if (values.length > columns.length) fail("hay más columnas de las previstas.");
      const row = Object.fromEntries(columns.map((name, i) => [name, values[i] ?? ""]));
      const type = row.tipo.trim().toLowerCase();

      if (type === "año") {
        const year = Number(row.año);
        const forecast = parseAmount(row.bruto);
        if (!Number.isInteger(year) || year < 1900 || year > 9999 || years.has(year)) fail("el año no es válido o está duplicado.");
        if (Number.isNaN(forecast) || forecast < 0 || row.empresa.length > 120) fail("la previsión o la empresa del año no es válida.");
        years.set(year, { ...newYear(year, row.empresa, ""), forecast });
      } else if (type === "nómina" || type === "nomina") {
        payrolls.push({ row, fail });
      } else if (type === "empresa" || type === "concepto") {
        const name = type === "empresa" ? row.empresa : row.concepto;
        const collection = type === "empresa" ? companies : origins;
        if (!name.trim() || name.length > 120 || collection.has(name)) fail("el nombre está vacío, es demasiado largo o está duplicado.");
        if (type === "empresa") {
          const base64 = row.base64.trim();
          const bundled = Object.keys(embeddedCompanyLogos).find(path => embeddedCompanyLogos[path] === base64);
          if (base64 && !bundled && !/^iVBORw0KGgo[a-z0-9+/]*={0,2}$/i.test(base64)) fail("el logo no es un PNG válido en Base64.");
          const logo = bundled ?? (base64 ? "data:image/png;base64," + base64 : "");
          companies.set(name, { name, logo });
        } else {
          origins.add(name);
        }
      } else {
        fail("tipo de fila desconocido.");
      }
    }

    const grouped = new Map();
    for (const { row, fail } of payrolls) {
      const year = years.get(Number(row.año));
      const label = row.periodo.trim().toLowerCase();
      const period = csvPeriods.findIndex(period => period.toLowerCase() === label);
      if (!year || period < 0) fail("el año o el periodo de la nómina no es válido.");
      const gross = parseAmount(row.bruto);
      const net = parseAmount(row.neto);
      if (Number.isNaN(gross) || Number.isNaN(net) || row.empresa.length > 120 || row.concepto.length > 120) {
        fail("hay un importe, empresa o concepto que no es válido.");
      }
      const key = year.payments[period];
      const entries = grouped.get(key) ?? [];
      const labelSource = row.concepto.trim();
      const builtIn = !origins.has(labelSource) && Object.keys(sources).find(code => sources[code] === labelSource);
      const source = labelSource ? (builtIn || conceptCode(labelSource)) : "";
      entries.push({ company: row.empresa || (year.company ? null : ""), source, gross, net });
      grouped.set(key, entries);
    }
    for (const [payment, entries] of grouped) {
      Object.assign(payment, entries[0]);
      if (entries.length > 1) {
        payment.allocations = entries;
        for (const field of amountFields) payment[field] = total(entries.map(entry => entry[field]));
      }
    }
    const catalog = { companies: Array.from(companies.values()), origins: Array.from(origins) };
    const backup = { version: 1, years: Array.from(years.values()), catalog };
    validateBackup(backup, { enforcePaycheckLimits: true });
    backup.catalog = readCatalog(backup);
    return backup;
  }

  return { periods, months, sourceLabel, conceptCode, isFixedConcept, defaultConcept, amountFields, numberFormat, parseAmount, newYear, lastAddableYear, validateBackup,
    readCatalog, renameCompany, renameConcept, retireConcept, summarize, change, byCompany, paycheckCompany, updatePaycheck, applyPaycheckChanges, addPaycheck,
    removePaycheck, pasteAmounts, demoYears, demoCatalog, csvVersion, toCsv, fromCsv, encodeCopy, decodeCopy };
})();
if (typeof module !== "undefined") module.exports = Salary;
