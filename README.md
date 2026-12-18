# 📊 Historial salarial

Registra el bruto y el neto de tus nóminas y pagas extra. Consulta cómo han cambiado tus ingresos por año, compara el bruto registrado con tu previsión y revisa cuánto corresponde a cada empresa.

**Nóminas y pagas extra · Comparativa en tabla y gráfico · Datos guardados en el navegador**

## Empezar

Abre [`index.html`](index.html) en tu navegador desde una copia local del repositorio. La aplicación funciona con HTML, CSS y JavaScript, sin instalación ni servidor.

1. **Prepara el año.** Selecciónalo en **Evolución anual** o usa **+** para añadir otro. A partir del 1 de octubre puedes añadir también el año siguiente. Introduce una **Previsión bruta anual** si quieres comparar lo registrado con lo que esperas ingresar.
2. **Registra los importes.** Introduce el bruto y el neto de cada periodo o pega ambas columnas desde Excel empezando en **Bruto**. El pegado sigue el orden visible de las filas, incluidos los desgloses y las pagas extra. Usa **Añadir desglose** (`+`) cuando haya varios pagos en un mismo periodo.
3. **Organiza por empresa y concepto.** En **Catálogo** puedes añadir empresas con un logo opcional y crear conceptos como Guardias u Horas extra. **Nómina** y **Extrapolación** están disponibles como conceptos fijos.
4. **Consulta la evolución.** Revisa el resumen del año y los **Totales por empresa**. En **Comparativa anual**, selecciona **Resumen**, **Deducciones**, **Bruto por periodo** o **Neto por periodo** y alterna entre tabla y gráfico.

**Rellenar año** completa los campos vacíos de la primera entrada de cada periodo del intervalo. Puedes indicar bruto, neto, empresa y concepto. Con **12 pagas** se rellenan los meses. Con **14 pagas** se incluyen también las extras de junio y diciembre que entren en el intervalo.

Cada importe de nómina o paga extra admite de **0,00 € a 9.999,99 €**. La suma de los desgloses de cada mes tiene ese mismo límite, por separado para bruto y neto. Las pagas extra se registran como periodos aparte. Un campo vacío queda pendiente y **0,00 €** cuenta como importe registrado.

Activa **Demo** para explorar un historial ficticio de 2018 a 2026. Puedes editarlo mientras la demo está activa. Al apagarla, vuelves a tus datos guardados.

## Qué muestra la comparativa

| Indicador | Cómo se interpreta |
| --- | --- |
| Totales y medias | Los totales suman lo registrado, incluidas las pagas extra. La media divide el total entre los periodos con importe. Los desgloses de un mes cuentan como un solo periodo. |
| Cobertura | `9/12 (+1)` indica nueve meses y una extra con algún importe sin extrapolar. Se muestra por separado para bruto y neto si difieren. |
| Parcial y Extrapolación | **Parcial** indica que falta completar algún mes de un año con datos. Las pagas extra quedan fuera de esta comprobación. **Extrapolación** señala años con ese concepto. Los importes extrapolados se suman a los totales y quedan fuera de la cobertura. |
| Variación anual y previsión | La variación compara los importes registrados con los del año anterior. Si falta completar algún bruto mensual, el balance muestra qué porcentaje del bruto previsto está registrado. Con el bruto mensual completo, muestra la diferencia en euros y en porcentaje. |
| Deducciones | Resta el neto del bruto de los pagos con ambos importes y calcula el porcentaje sobre su bruto. En el gráfico puedes alternar entre **% del bruto** y **Total en €**. |

En los gráficos de **Bruto por periodo** y **Neto por periodo**, puedes pulsar los años de la leyenda para mostrar u ocultar sus líneas.

## Mis datos

Las nóminas, las previsiones y el catálogo se guardan en el navegador mediante `localStorage`. Los datos del archivo local, de `localhost` y de GitHub Pages se guardan por separado.

- **CSV.** Pulsa **Descargar CSV** para guardar el historial completo o usa la [plantilla CSV](assets/plantilla-historial-salarial.csv) para rellenarlo en una hoja de cálculo. Para restaurarlo, pulsa **Seleccionar CSV** y **Revisar e importar CSV**. El nombre del archivo incluye la versión del formato y la fecha y hora de descarga en UTC.
- **Código.** Pulsa **Copiar código** y guarda la copia completa, incluido el prefijo `ST1:`. Para restaurarla, pégala en **Código para importar** y pulsa **Revisar e importar**. La copia conserva también la fecha de última modificación y el año activo.

Ambos métodos muestran un resumen antes de confirmar el reemplazo del historial y del catálogo guardados.

## Mantener el proyecto

La versión de la aplicación se muestra al pie de [`index.html`](index.html). El prefijo `ST1:` identifica el formato de la copia mediante código. La versión del CSV se indica en el nombre del archivo.

| Archivo o carpeta | Contenido |
| --- | --- |
| [`index.html`](index.html), [`assets/css/styles.css`](assets/css/styles.css) | Interfaz y estilos. |
| [`assets/js/app.js`](assets/js/app.js) | Edición de nóminas, comparativa, catálogo y almacenamiento local. |
| [`assets/js/salary.js`](assets/js/salary.js) | Cálculos, validación de importes, datos de ejemplo y formatos de copia. |
| [`assets/js/comparison-chart.js`](assets/js/comparison-chart.js) | Gráficos de la comparativa. |
| [`assets/companies/`](assets/companies/), [`assets/favicon.svg`](assets/favicon.svg) | Logos de empresas y favicon. |
| [`test/salary.test.cjs`](test/salary.test.cjs) | Pruebas de cálculos, validación, CSV y copias mediante código. |

### Pruebas

Ejecuta las pruebas desde la raíz del proyecto con Node.js.

```sh
node test/salary.test.cjs
```

El proyecto se distribuye con la [licencia MIT](LICENSE).
