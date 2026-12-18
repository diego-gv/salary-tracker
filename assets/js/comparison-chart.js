"use strict";

const ComparisonChart = (() => {
  const svgNamespace = "http://www.w3.org/2000/svg";
  const euro = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
  const wholeEuro = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

  function svg(tag, attributes = {}, label = "") {
    const node = document.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (label) node.textContent = label;
    return node;
  }

  function chart(labels, series, description, availableWidth = 0, formatAxis) {
    const values = series.flatMap(item => item.values).filter(value => value !== null);
    if (!values.length) return null;

    const columnWidth = labels.some(label => label.mark) ? 40 : 22;
    const width = Math.max(Math.floor(availableWidth), 320, 52 + labels.length * columnWidth);
    const height = 330;
    const right = width - 10;
    const top = 10;
    const horizontalAxis = height - 25;
    const bottom = horizontalAxis - 10;

    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = min === max ? Math.max(100, Math.abs(min) * .05) : 0;
    const minimum = min >= 0 ? Math.max(0, min - padding) : min - padding;
    const maximum = max < 0 ? Math.min(0, max + padding) : max + padding;
    const interval = (maximum - minimum) / 5;
    const magnitude = 10 ** Math.floor(Math.log10(interval));
    const target = interval / magnitude;
    const factor = [1, 2, 2.5, 5, 10].reduce((best, candidate) =>
      Math.abs(target - candidate) < Math.abs(target - best) ? candidate : best);
    const step = Math.max(1, Math.round(magnitude * factor));
    const low = Math.floor(minimum / step) * step;
    const high = Math.ceil(maximum / step) * step;
    const formatter = step < 100 ? euro : wholeEuro;
    const axisLabel = formatAxis ?? (value => formatter.format(value / 100));
    const left = Math.max(44, Math.ceil(Math.max(axisLabel(low).length, axisLabel(high).length) * 5.7) + 10);
    const firstX = left + 20;
    const lastX = right - (labels.at(-1)?.mark ? 10 : 4);
    const x = index => labels.length === 1 ? (firstX + lastX) / 2 : firstX + index / (labels.length - 1) * (lastX - firstX);
    const y = value => bottom - (value - low) / (high - low) * (bottom - top);

    const plot = svg("svg", {
      class: "comparison-plot",
      width,
      height,
      viewBox: "0 0 " + width + " " + height,
      role: "img",
      "aria-label": description,
    });

    labels.forEach((_, index) => {
      const column = x(index);
      plot.append(svg("line", { x1: column, x2: column, y1: top, y2: bottom, class: "chart-column" }));
    });

    for (let tick = low; tick <= high; tick += step) {
      const row = y(tick);
      plot.append(svg("line", { x1: left, x2: right, y1: row, y2: row, class: tick === 0 ? "chart-zero" : "chart-gridline" }));
      plot.append(svg("text", { x: left - 8, y: row + 3.5, "text-anchor": "end", class: "chart-label" }, axisLabel(tick)));
    }
    labels.forEach((label, index) => {
      const labelX = x(index);
      const labelY = horizontalAxis + 17;
      plot.append(svg("text", {
        x: labelX - (label.mark ? 6 : 0), y: labelY, "text-anchor": "middle", class: "chart-label",
      }, label.short));
      if (label.mark) {
        plot.append(svg("use", {
          href: label.mark.icon, x: labelX + 7, y: labelY - 10, width: 12, height: 12,
          class: "ui-icon chart-year-mark " + label.mark.colorClass, "aria-hidden": "true",
        }));
      }
    });

    for (const item of series) {
      let path = "";
      let gaps = "";
      let previous = null;
      const points = [];
      item.values.forEach((value, index) => {
        if (value === null) return;
        const cx = x(index);
        const cy = y(value);
        const contiguous = previous && previous.index === index - 1;
        if (previous && !contiguous) gaps += " M" + previous.cx + " " + previous.cy + " L" + cx + " " + cy;
        path += (contiguous ? " L" : " M") + cx + " " + cy;
        previous = { index, cx, cy };
        const point = svg("circle", { cx, cy, r: 3.4, fill: item.color, class: "chart-point" });
        const detail = item.pointLabel ? item.pointLabel(index) : euro.format(value / 100);
        point.append(svg("title", {}, labels[index].full + " · " + item.label + " · " + detail));
        points.push(point);
      });
      if (!points.length) continue;
      if (gaps) plot.append(svg("path", { d: gaps, stroke: item.color, class: "chart-line chart-gap" }));
      const line = svg("path", { d: path, stroke: item.color, class: "chart-line" });
      if (item.dashed) line.setAttribute("stroke-dasharray", "4 3");
      plot.append(line, ...points);
    }

    return plot;
  }

  return { chart };
})();
