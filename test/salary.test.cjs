"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const Salary = require("../assets/js/salary.js");

function backup(years, catalog = Salary.readCatalog({})) {
  return { version: 1, years, catalog, activeYear: years.at(-1).year, lastModified: "2026-12-18T10:30:00.000Z" };
}

test("el código de copia conserva nóminas, catálogo, año activo y fecha de modificación", async () => {
  const data = backup(Salary.demoYears(), Salary.demoCatalog());
  const code = await Salary.encodeCopy(data);
  assert.match(code, /^ST1:[A-Za-z0-9+/]+=*$/);
  const wrapped = code.match(/.{1,76}/g).join("\n");
  assert.deepEqual(await Salary.decodeCopy(wrapped), data);
});

test("rechaza códigos de otras aplicaciones, códigos dañados y copias que superan el límite al descomprimir", async () => {
  const { gzipSync } = require("node:zlib");
  await assert.rejects(Salary.decodeCopy("MS1:AAAA"), /formato del código/);
  await assert.rejects(Salary.decodeCopy("VC3:AAAA"), /formato del código/);
  await assert.rejects(Salary.decodeCopy("ST1:AAAA"));
  const oversized = gzipSync(" ".repeat(8 * 1024 * 1024 + 1)).toString("base64");
  await assert.rejects(Salary.decodeCopy("ST1:" + oversized), /demasiado grande/);
});

test("permite añadir el año siguiente del 1 de octubre al 31 de diciembre", () => {
  assert.equal(Salary.lastAddableYear(new Date(2026, 8, 30, 23, 59)), 2026);
  assert.equal(Salary.lastAddableYear(new Date(2026, 9, 1)), 2027);
  assert.equal(Salary.lastAddableYear(new Date(2026, 11, 31, 23, 59)), 2027);
  assert.equal(Salary.lastAddableYear(new Date(2027, 0, 1)), 2027);
});

test("lee euros con coma o punto decimal, miles y cero explícito", () => {
  for (const [input, expected] of [
    ["  ", null], ["0", 0], ["2.013,02 €", 201302],
    ["2.013", 201300], ["2013.02", 201302], ["2 013,02", 201302], ["-0,05", -5],
    ["2,013.02€", 201302], ["-1,002,555.7 €", -100255570],
  ]) assert.equal(Salary.parseAmount(input), expected, input);
  for (const input of ["1,234", "17e3", "12.34,56", "12,34.56", "a", "1.000.000.000,00"]) {
    assert.ok(Number.isNaN(Salary.parseAmount(input)), input);
  }
});

test("el ejemplo abarca de 2018 a 2026 con 12 y 14 pagas y un cambio de empresa", () => {
  const years = Salary.demoYears();
  assert.deepEqual(years.map(({ year }) => year), [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
  const summaries = years.map(Salary.summarize);
  assert.deepEqual(summaries.map(({ grossCount }) => grossCount), [14, 14, 14, 13, 12, 12, 12, 12, 12]);
  assert.equal(summaries[0].gross, 2_100_000);
  assert.equal(summaries[0].avgNet, 127_849);
  assert.deepEqual(summaries[2].variance, { amount: -110_000, rate: -110_000 / 2_380_000 });
  assert.deepEqual(Salary.byCompany(years[3]), [
    { name: "Google", gross: 1_340_000, net: 1_109_180 },
    { name: "Amazon", gross: 1_330_000, net: 1_033_384 },
  ]);
  assert.equal(years[8].company, "Netflix");
  assert.equal(summaries[8].gross, 4_250_000);
  assert.equal(summaries[8].net, 3_120_787);
  assert.deepEqual(Salary.change(summaries[8].gross, summaries[7].gross), {
    amount: 530_000, rate: 530_000 / 3_720_000,
  });
});

test("reparte un periodo entre empresas y exporta cada nómina una sola vez", () => {
  const year = Salary.newYear(2026, "Empresa A");
  const payment = year.payments[0];
  Object.assign(payment, {
    gross: 300_000,
    net: 235_000,
    allocations: [
      { company: "Empresa A", gross: 200_000, net: 150_000 },
      { company: "Empresa B", gross: 100_000, net: 85_000 },
    ],
  });
  assert.equal(Salary.summarize(year).gross, 300_000);
  assert.equal(Salary.summarize(year).netCount, 1);
  assert.deepEqual(Salary.byCompany(year), [
    { name: "Empresa A", gross: 200_000, net: 150_000 },
    { name: "Empresa B", gross: 100_000, net: 85_000 },
  ]);
  assert.deepEqual(Salary.validateBackup({ version: 1, years: [year] }), [year]);
  const january = Salary.toCsv(backup([year])).split("\r\n").filter(line => line.includes(";Enero;"));
  assert.equal(january.length, 2);
  assert.ok(january[0].includes('Empresa A;Nómina;2000,00;1500,00;'));
  assert.ok(january[1].includes('Empresa B;Nómina;1000,00;850,00;'));
  payment.allocations[0].gross -= 1;
  assert.throws(() => Salary.validateBackup({ version: 1, years: [year] }), /repartos/);
});

test("mantiene los céntimos en el reparto y admite importes pendientes o negativos por nómina", () => {
  const year = Salary.newYear(2026);
  const payment = year.payments[0];
  payment.gross = 100;
  payment.allocations = [
    { company: "Empresa A", gross: 33, net: null },
    { company: "Empresa B", gross: 34, net: null },
    { company: "Empresa C", gross: 33, net: null },
  ];
  Salary.updatePaycheck(payment, 1, "gross", -4);
  Salary.updatePaycheck(payment, 0, "net", 0);
  assert.equal(payment.gross, 62);
  assert.equal(payment.net, 0);
  assert.deepEqual(payment.allocations.map(item => item.net), [0, null, null]);
  assert.doesNotThrow(() => Salary.validateBackup({ version: 1, years: [year] }));
});

test("limita cada total mensual y valida los cambios de varias nóminas en conjunto", () => {
  const year = Salary.newYear(2026);
  const january = year.payments[0];
  january.gross = 400_000;
  const second = Salary.addPaycheck(january);
  Salary.applyPaycheckChanges(year, [{ row: 0, part: second, field: "gross", value: 599_999 }]);
  assert.equal(january.gross, 999_999);

  assert.throws(() => Salary.applyPaycheckChanges(year, [
    { row: 1, part: 0, field: "gross", value: 100_000 },
    { row: 0, part: second, field: "gross", value: 600_000 },
  ]), /Enero de 2026.*0,00 y 9\.999,99/);
  assert.equal(year.payments[1].gross, null);
  assert.equal(january.gross, 999_999);

  assert.throws(() => Salary.applyPaycheckChanges(year, [
    { row: 0, part: 0, field: "net", value: 100 },
    { row: 0, part: second, field: "net", value: -1 },
  ]), /neto de cada nómina debe estar entre 0,00 y 9.999,99/);
  assert.equal(january.net, null);

  Salary.applyPaycheckChanges(year, [
    { row: 0, part: 0, field: "gross", value: 900_000 },
    { row: 0, part: second, field: "gross", value: 99_999 },
    { row: 0, part: second, field: "net", value: 0 },
  ]);
  assert.equal(january.gross, 999_999);
  assert.equal(january.net, 0);
});

test("al importar se limita cada nómina y el total mensual, sin limitar la suma de las extras", () => {
  const year = Salary.newYear(2026);
  year.forecast = 5_000_000;
  const extra = year.payments[6];
  extra.gross = 600_000;
  const second = Salary.addPaycheck(extra);
  Salary.applyPaycheckChanges(year, [{ row: 6, part: second, field: "gross", value: 600_000 }]);
  assert.equal(extra.gross, 1_200_000);
  year.payments[0].net = 999_999;
  const data = backup([year]);
  assert.doesNotThrow(() => Salary.fromCsv(Salary.toCsv(data)));

  assert.throws(() => Salary.applyPaycheckChanges(year, [
    { row: 6, part: second, field: "gross", value: 11_111_100 },
  ]), /Extra .*bruto de cada nómina/);
  assert.equal(extra.allocations[second].gross, 600_000);

  year.payments[0].net = 1_000_000;
  assert.doesNotThrow(() => Salary.validateBackup(data));
  assert.throws(() => Salary.validateBackup(data, { enforcePaycheckLimits: true }), /neto de cada nómina/);
  assert.throws(() => Salary.fromCsv(Salary.toCsv(data)), /neto de cada nómina/);

  year.payments[0].net = 0;
  Salary.updatePaycheck(extra, second, "gross", 11_111_100);
  assert.throws(() => Salary.fromCsv(Salary.toCsv(data)), /Extra .*bruto de cada nómina/);
});

test("añade varias nóminas y recalcula los totales al borrar una sola", () => {
  const year = Salary.newYear(2026, "Empresa habitual");
  const payment = year.payments[0];
  payment.gross = 200_000;
  payment.net = 150_000;
  assert.equal(Salary.addPaycheck(payment), 1);
  assert.equal(Salary.summarize(year).gross, 200_000);
  assert.equal(payment.allocations[1].gross, null);
  Salary.updatePaycheck(payment, 1, "company", "Otra empresa");
  Salary.updatePaycheck(payment, 1, "source", "custom:Guardias");
  Salary.updatePaycheck(payment, 1, "gross", 50_000);
  assert.equal(payment.gross, 250_000);
  assert.deepEqual(Salary.byCompany(year), [
    { name: "Empresa habitual", gross: 200_000, net: 150_000 },
    { name: "Otra empresa", gross: 50_000, net: null },
  ]);
  assert.ok(Salary.toCsv(backup([year])).includes('Otra empresa;Guardias;500,00;'));
  assert.equal(Salary.addPaycheck(payment), 2);
  Salary.updatePaycheck(payment, 2, "net", 30_000);
  Salary.removePaycheck(payment, 1);
  assert.equal(payment.gross, 200_000);
  assert.equal(payment.net, 180_000);
  assert.equal(payment.allocations[1].net, 30_000);
  assert.doesNotThrow(() => Salary.validateBackup({ version: 1, years: [year] }));
  Salary.removePaycheck(payment, 1);
  assert.equal(payment.net, 150_000);
  assert.equal(payment.gross, 200_000);
  assert.equal(payment.source, "payslip");
  assert.equal(payment.allocations, undefined);
});

test("inicializa el catálogo y restaura los conceptos fijos en las copias", () => {
  const fixed = ["Nómina", "Extrapolación"];
  const defaults = { companies: [{ name: "Google", logo: "assets/companies/google.svg" }], origins: fixed };
  assert.deepEqual(Salary.readCatalog({}), defaults);
  const catalog = { companies: [{ name: "Empresa A", logo: "data:image/png;base64,QQ==" }], origins: ["Guardias"] };
  assert.deepEqual(Salary.readCatalog({ catalog }), { ...catalog, origins: ["Guardias", ...fixed] });
  const empty = { companies: [], origins: [] };
  assert.deepEqual(Salary.readCatalog({ catalog: empty }), { ...empty, origins: fixed });
  const demo = Salary.demoCatalog();
  assert.deepEqual(Salary.readCatalog({ catalog: demo }), demo);
  assert.deepEqual(demo.companies.map(({ name }) => name), ["Google", "Amazon", "Netflix"]);
  assert.equal(Salary.defaultConcept(Salary.readCatalog({ catalog })), "payslip");
  assert.equal(Salary.defaultConcept(defaults), "payslip");
  assert.equal(Salary.conceptCode("Extrapolación"), "estimate");
  assert.throws(() => Salary.readCatalog({ catalog: { ...catalog, companies: [{ name: "Empresa A", logo: "https://example.test/a.png" }] } }));
});

test("renombra las referencias en el historial y conserva el concepto de nóminas ya registradas al borrarlo", () => {
  const year = Salary.newYear(2026, "Empresa A");
  const payment = year.payments[0];
  payment.gross = 200_000;
  for (const entry of year.payments) entry.source = "custom:Guardias";
  Salary.addPaycheck(payment, "custom:Guardias");
  Salary.updatePaycheck(payment, 1, "company", "Empresa A");
  Salary.updatePaycheck(payment, 1, "net", 30_000);
  Salary.renameCompany([year], "Empresa A", "Empresa B");
  Salary.renameConcept([year], "Guardias", "Retribución mensual");
  assert.deepEqual(Salary.byCompany(year), [{ name: "Empresa B", gross: 200_000, net: 30_000 }]);
  assert.equal(Salary.sourceLabel(payment.allocations[1].source), "Retribución mensual");
  Salary.retireConcept([year], "Retribución mensual");
  assert.equal(Salary.sourceLabel(payment.allocations[0].source), "Retribución mensual");
  assert.equal(year.payments[1].source, "");
  assert.ok(Salary.toCsv(backup([year])).includes(";concepto;bruto;neto;base64"));
  assert.ok(Salary.toCsv(backup([year])).includes('Retribución mensual'));
  assert.doesNotThrow(() => Salary.validateBackup({ version: 1, years: [year] }));
});

test("protege los conceptos fijos y detecta la extrapolación en cualquier nómina", () => {
  const year = Salary.newYear(2026);
  const [january, february] = year.payments;
  assert.equal(Salary.summarize(year).hasExtrapolation, false);
  february.source = "estimate";
  for (const name of ["Nómina", "Extrapolación"]) {
    Salary.renameConcept([year], name, "Otro concepto");
    Salary.retireConcept([year], name);
  }
  assert.equal(january.source, "payslip");
  assert.equal(february.source, "estimate");
  assert.equal(Salary.summarize(year).hasExtrapolation, true);
  january.gross = 100_000;
  const extra = Salary.addPaycheck(january, "custom:Extrapolación");
  Salary.updatePaycheck(january, extra, "net", 0);
  assert.equal(Salary.summarize(year).hasExtrapolation, true);
  const restored = Salary.fromCsv(Salary.toCsv(backup([year])));
  assert.equal(restored.years[0].payments[0].allocations[1].source, "estimate");
  assert.equal(Salary.summarize(restored.years[0]).hasExtrapolation, true);
});

test("distingue importes pendientes, cero y deducciones de pagos incompletos", () => {
  const entry = Salary.newYear(2026, "Empresa 1");
  assert.equal(Salary.summarize(entry).gross, null);
  Object.assign(entry.payments[0], { gross: 0, net: 0 });
  Object.assign(entry.payments[1], { gross: 10000, net: 7500, company: "Empresa 2" });
  entry.payments[2].gross = 24000;
  const summary = Salary.summarize(entry);
  assert.equal(summary.gross, 34000);
  assert.equal(summary.net, 7500);
  assert.equal(summary.avgNet, 3750);
  assert.equal(summary.deductionRate, .25);
  assert.deepEqual(Salary.byCompany(entry), [
    { name: "Empresa 1", gross: 24000, net: 0 },
    { name: "Empresa 2", gross: 10000, net: 7500 },
  ]);
  assert.deepEqual(Salary.change(1000, 0), { amount: 1000, rate: null });
});

test("separa meses y extras, y calcula las deducciones por nómina completa", () => {
  const year = Salary.newYear(2026, "Empresa 1");
  assert.deepEqual(Salary.summarize(year).coverage.gross, { months: 0, extras: 0, pending: false });

  const january = year.payments[0];
  Object.assign(january, { gross: 100_000, net: 80_000 });
  const additional = Salary.addPaycheck(january);
  Salary.updatePaycheck(january, additional, "gross", 50_000);
  Salary.addPaycheck(january);
  year.payments[1].net = 0;
  year.payments[6].gross = 0;

  const summary = Salary.summarize(year);
  assert.deepEqual(summary.coverage, {
    gross: { months: 1, extras: 1, pending: true },
    net: { months: 2, extras: 0, pending: true },
  });
  assert.equal(summary.gross, 150_000);
  assert.equal(summary.deductions, 20_000);
  assert.equal(summary.deductionRate, .2);
  assert.equal(summary.pairedCount, 1);
});

test("excluye las extrapolaciones de la cobertura aunque haya varias nóminas en el periodo", () => {
  const year = Salary.newYear(2026);
  const [january, february, march] = year.payments;
  Object.assign(january, { gross: 100_000, net: 80_000 });
  const extraJanuary = Salary.addPaycheck(january, "estimate");
  Salary.updatePaycheck(january, extraJanuary, "gross", 50_000);
  Object.assign(february, { gross: 100_000, net: 80_000, source: "estimate" });
  march.gross = 100_000;
  const extraMarch = Salary.addPaycheck(march, "estimate");
  Salary.updatePaycheck(march, extraMarch, "net", 80_000);
  Object.assign(year.payments[6], { gross: 100_000, net: 80_000, source: "estimate" });
  year.payments[13].net = 0;

  const summary = Salary.summarize(year);
  assert.deepEqual(summary.coverage, {
    gross: { months: 2, extras: 0, pending: true },
    net: { months: 1, extras: 1, pending: true },
  });
  assert.equal(summary.gross, 450_000);
  assert.equal(summary.net, 320_000);
  assert.equal(summary.grossCount, 4);
  assert.equal(summary.netCount, 5);
  assert.equal(summary.hasExtrapolation, true);
  assert.deepEqual(summary.extrapolatedPeriods.slice(0, 3), [
    { gross: true, net: false },
    { gross: true, net: true },
    { gross: false, net: true },
  ]);
  assert.deepEqual(summary.extrapolatedPeriods[6], { gross: true, net: true });
  assert.deepEqual(summary.extrapolatedPeriods[13], { gross: false, net: false });
});

test("comprueba si los meses están completos sin tener en cuenta las extras", () => {
  const year = Salary.newYear(2026);
  for (const index of Salary.months) {
    Object.assign(year.payments[index], { gross: 100_000, net: 80_000 });
  }
  year.payments[0].source = "estimate";
  year.payments[6].gross = 100_000;

  const complete = Salary.summarize(year);
  assert.equal(complete.hasExtrapolation, true);
  assert.deepEqual(complete.monthlyComplete, { gross: true, net: true });
  assert.equal(complete.coverage.gross.months, 11);

  year.payments[1].net = null;
  assert.deepEqual(Salary.summarize(year).monthlyComplete, { gross: true, net: false });
  year.payments[1].gross = null;
  assert.deepEqual(Salary.summarize(year).monthlyComplete, { gross: false, net: false });
});

test("valida todas las filas del pegado antes de devolver los cambios", () => {
  assert.deepEqual(Salary.pasteAmounts("2,900.36€\t2,000.22€\n3,000.08€\t2,100.45€", 0, "gross"), [
    { row: 0, field: "gross", amount: 290036 },
    { row: 0, field: "net", amount: 200022 },
    { row: 1, field: "gross", amount: 300008 },
    { row: 1, field: "net", amount: 210045 },
  ]);
  assert.deepEqual(Salary.pasteAmounts("1.234,56\t1.000,00\r\n0\t\r\n", 5, "gross"), [
    { row: 5, field: "gross", amount: 123456 },
    { row: 5, field: "net", amount: 100000 },
    { row: 6, field: "gross", amount: 0 },
    { row: 6, field: "net", amount: null },
  ]);
  assert.throws(() => Salary.pasteAmounts("100\t90\n300\ttexto", 0, "gross"));
  assert.throws(() => Salary.pasteAmounts("100\t90", 0, "net"));
  assert.throws(() => Salary.pasteAmounts("100\n90", 13, "gross"));
});

test("restaura los datos completos y rechaza duplicados o importes dañados", () => {
  const years = Salary.demoYears();
  const data = { version: 1, years };
  assert.deepEqual(Salary.validateBackup(JSON.parse(JSON.stringify(data))), years);
  assert.throws(() => Salary.validateBackup({ version: 1, years: [years[0], years[0]] }));
  years[0].payments[0].net = "100";
  assert.throws(() => Salary.validateBackup(data));
});

test("escapa fórmulas, comillas y saltos de línea en el CSV", () => {
  const entry = Salary.newYear(2026, '=2+"empresa"');
  Object.assign(entry.payments[0], { company: '\'-A; ejemplo\r\n"confirmado"', gross: 0, net: null });
  const original = backup([entry]);
  const csv = Salary.toCsv(original);
  assert.ok(csv.startsWith("\uFEFFtipo;año;periodo;"));
  assert.ok(!csv.split("\r\n").some(row => row.startsWith("historial;")));
  assert.ok(csv.includes("''-A"));
  const restored = Salary.fromCsv(csv);
  assert.deepEqual(restored.years[0].payments[0], entry.payments[0]);
  assert.equal(Salary.toCsv(restored), csv);
});

test("una nómina sin empresa no hereda la del año y mantiene ese estado en el CSV", () => {
  const year = Salary.newYear(2026, "Google");
  Object.assign(year.payments[0], { gross: 200_000, company: null });
  Object.assign(year.payments[1], { gross: 150_000 });
  const restored = Salary.fromCsv(Salary.toCsv(backup([year]))).years[0];
  assert.equal(restored.payments[0].company, null);
  assert.deepEqual(Salary.byCompany(restored), [
    { name: "", gross: 200_000, net: null },
    { name: "Google", gross: 150_000, net: null },
  ]);
});

test("restaura el historial CSV completo con nóminas adicionales, previsiones y logos", () => {
  const original = backup(Salary.demoYears(), Salary.demoCatalog());
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=";
  original.catalog.companies.push({ name: "Otra empresa", logo: "data:image/png;base64," + png });
  original.catalog.companies.push({ name: "Empresa sin logo", logo: "" });
  const csv = Salary.toCsv(original);
  assert.ok(csv.includes("año;2026;;Netflix;;42000,00;;"));
  assert.ok(csv.includes(`empresa;;;Otra empresa;;;;${png}\r\n`));
  assert.ok(!csv.split("\r\n").some(row => row.startsWith("logo;")));
  const restored = Salary.fromCsv(csv);
  assert.deepEqual(restored.catalog, original.catalog);
  assert.deepEqual(restored.years.map(Salary.summarize), original.years.map(Salary.summarize));
  assert.deepEqual(Salary.byCompany(restored.years[3]), Salary.byCompany(original.years[3]));
  assert.equal(restored.activeYear, undefined);
  assert.equal(restored.lastModified, undefined);
  assert.throws(() => Salary.fromCsv(csv.replace(png, "logo-inválido")), /PNG válido/);
});

test("la plantilla se puede restaurar y detecta filas CSV con errores", () => {
  const template = require("node:fs").readFileSync(require("node:path").join(__dirname, "../assets/plantilla-historial-salarial.csv"), "utf8");
  const restored = Salary.fromCsv(template);
  assert.ok(template.includes(";Extra 1;") && template.includes(";Extra 2;"));
  assert.ok(!template.includes("☀️") && !template.includes("❄️"));
  assert.deepEqual(restored.catalog.origins, ["Nómina", "Extrapolación"]);
  assert.match(template, /concepto;;;;Extrapolación;;;/);
  assert.ok(restored.years[0].payments.every(payment => payment.gross === null && payment.net === null));
  assert.throws(() => Salary.fromCsv(template.replace("nómina;2026;Enero;", "nómina;2026;Mes desconocido;")), /periodo/);
  const extra = Salary.fromCsv(template + "nómina;2026;Enero;Empresa B;Nómina;1234,56;;\r\n");
  assert.deepEqual(extra.years[0].payments[0].allocations.map(entry => entry.gross), [null, 123456]);
  assert.throws(() => Salary.fromCsv(template + '"texto sin cerrar'), /CSV no válido/);
});

test("el CSV solo admite las columnas de la plantilla actual", () => {
  const csv = Salary.toCsv(backup([Salary.newYear(2026)]));
  assert.equal(Salary.csvVersion, 1);
  assert.throws(() => Salary.fromCsv(csv.replace(";base64", ";logo_base64")), /columnas/);
  assert.throws(() => Salary.fromCsv(csv.replace(";base64", ";nota;base64")), /columnas/);
});
