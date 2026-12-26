/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const PARTS =
  "BarChart, LineChart, RankedBars, SplitBar, Sparkline or Meter from @/components/ui (COMPONENTS.md says which)";

const LIBRARY = `A chart from a library has its own scale, colors, legend and tooltip. Use ${PARTS}.`;
const COLOR =
  'Chart colors were checked against each other, and the charts pick them. Pass a name from @/components/ui/chart-color, such as color="teal".';
const HAND_DRAWN = `A bar drawn by hand has no scale, no numbers for screen readers and its own look. Use ${PARTS}.`;

/** Libraries that draw charts. */
const LIBRARIES =
  /^(recharts|victory|chart\.js|react-chartjs-2|echarts|echarts-for-react|highcharts|apexcharts|react-apexcharts|plotly\.js|react-plotly\.js|uplot|lightweight-charts|vega|vega-lite|vega-embed|@(visx|nivo|tremor|observablehq|unovis|ant-design\/(charts|plots)|mui\/x-charts)(\/.*)?)(\/.*)?$/;

/** A chart color as a variable or a class: `var(--chart-2)`, `bg-chart-band-1`. */
const CHART_COLOR = /-chart-(\d|band-|other\b)/;

const SIZES = new Set(["width", "height", "inlineSize", "blockSize", "flexGrow", "flexBasis"]);
/** With one of these it is a box at a place, such as a region of a picture, not a bar. */
const PLACES = new Set(["left", "right", "top", "bottom", "insetInlineStart", "insetInlineEnd"]);

function keyOf(property: ESTree.ObjectExpression["properties"][number]) {
  if (property.type !== "Property" || property.computed) return null;
  if (property.key.type === "Identifier") return property.key.name;
  return property.key.type === "Literal" ? String(property.key.value) : null;
}

/** A size worked out from data: a template such as `${share}%`, or any `flexGrow` but a number. */
function isFromData(key: string, value: ESTree.Node): boolean {
  if (value.type === "ConditionalExpression")
    return isFromData(key, value.consequent) || isFromData(key, value.alternate);
  if (key === "flexGrow") return value.type !== "Literal";
  return (
    value.type === "TemplateLiteral" &&
    value.expressions.length > 0 &&
    value.quasis.at(-1)?.value.raw === "%"
  );
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Charts are the ones in components/ui, with their colors by name." },
  },
  create(context) {
    const checkSource = (node: ESTree.Node & { source: { value: string } }) => {
      if (LIBRARIES.test(node.source.value)) context.report({ node, message: LIBRARY });
    };
    return {
      ImportDeclaration: checkSource,
      ImportExpression(node) {
        const { source } = node;
        if (
          source.type === "Literal" &&
          typeof source.value === "string" &&
          LIBRARIES.test(source.value)
        )
          context.report({ node, message: LIBRARY });
      },
      Literal(node) {
        if (typeof node.value === "string" && CHART_COLOR.test(node.value))
          context.report({ node, message: COLOR });
      },
      TemplateElement(node) {
        if (CHART_COLOR.test(node.value.raw)) context.report({ node, message: COLOR });
      },
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "style") return;
        const style =
          node.value?.type === "JSXExpressionContainer" ? node.value.expression : undefined;
        if (style?.type !== "ObjectExpression") return;
        if (style.properties.some((property) => PLACES.has(keyOf(property) ?? ""))) return;
        const isBar = style.properties.some((property) => {
          const key = keyOf(property);
          return (
            key !== null &&
            SIZES.has(key) &&
            property.type === "Property" &&
            isFromData(key, property.value)
          );
        });
        if (isBar) context.report({ node, message: HAND_DRAWN });
      },
    };
  },
});
