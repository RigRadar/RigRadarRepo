import { useEffect, useRef } from "react";
import {
    Chart,
    BarController,
    BarElement,
    ScatterController,
    LineElement,
    PointElement,
    CategoryScale,
    LinearScale,
    Tooltip,
    Legend,
} from "chart.js";

Chart.register(
    BarController,
    BarElement,
    ScatterController,
    LineElement,
    PointElement,
    CategoryScale,
    LinearScale,
    Tooltip,
    Legend
);

const BAR_COLOUR = "#1d4ed8";
const LINE_COLOUR = "#374151";
const NUMBER = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 2 });

function axisTitle(label, unit) {
    const text = unit ? `${label} (${unit})` : label;
    return { display: Boolean(text), text, color: "#111827" };
}

function commonOptions() {
    const reduceMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    return {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduceMotion ? false : undefined,
    };
}

function barConfig(stat) {
    const { labels = [], values = [] } = stat.data;
    return {
        type: "bar",
        data: {
        labels,
        datasets: [
            {
            label: stat.yLabel,
            data: values,
            backgroundColor: BAR_COLOUR,
            borderColor: "#1e3a8a",
            borderWidth: 1,
            },
        ],
        },
        options: {
        ...commonOptions(),
        scales: {
            x: {
            title: axisTitle(stat.xLabel),
            ticks: { autoSkip: false, maxRotation: 60 },
            },
            y: { beginAtZero: true, title: axisTitle(stat.yLabel, stat.unit) },
        },
        plugins: { legend: { display: false } },
        },
    };
}

function histogramConfig(stat) {
    const bins = stat.data.bins ?? [];
    return {
        type: "bar",
        data: {
        labels: bins.map((b) =>
                b.to === null
                    ? `${NUMBER.format(b.from)}+`
                    : `${NUMBER.format(b.from)}–${NUMBER.format(b.to)}`
            ),
        datasets: [
            {
            label: stat.yLabel,
            data: bins.map((b) => b.count),
            backgroundColor: BAR_COLOUR,
            borderColor: "#ffffff",
            borderWidth: 1,
            barPercentage: 1,
            categoryPercentage: 1,
            },
        ],
        },
        options: {
        ...commonOptions(),
        scales: {
            // For a histogram the unit belongs to the price ranges along the bottom.
            x: { title: axisTitle(stat.xLabel, stat.unit), ticks: { maxRotation: 60 } },
            y: {
            beginAtZero: true,
            ticks: { precision: 0 },
            title: axisTitle(stat.yLabel),
            },
        },
        plugins: { legend: { display: false } },
        },
    };
}

function scatterConfig(stat) {
    const points = stat.data.points ?? [];
    let max = 0;
    for (const p of points) max = Math.max(max, p.x, p.y);

    // Both axes share one range so the y = x line is a true diagonal.
    return {
        type: "scatter",
        data: {
        datasets: [
            {
            label: "Product",
            data: points,
            backgroundColor: BAR_COLOUR,
            borderColor: "#ffffff",
            borderWidth: 1,
            pointStyle: "circle",
            pointRadius: 4,
            pointHoverRadius: 6,
            },
            {
            label: "Same price in every store (y = x)",
            data: [
                { x: 0, y: 0 },
                { x: max, y: max },
            ],
            showLine: true,
            pointRadius: 0,
            borderColor: LINE_COLOUR,
            borderDash: [6, 4],
            borderWidth: 2,
            },
        ],
        },
        options: {
        ...commonOptions(),
        scales: {
            x: {
            type: "linear",
            min: 0,
            max,
            title: axisTitle(stat.xLabel, stat.unit),
            },
            y: {
            type: "linear",
            min: 0,
            max,
            title: axisTitle(stat.yLabel, stat.unit),
            },
        },
        plugins: {
            legend: { display: true, position: "bottom" },
            tooltip: {
            filter: (item) => item.datasetIndex === 0,
            callbacks: {
                label: (ctx) => {
                const { name, x, y } = ctx.raw;
                const unit = stat.unit ? ` ${stat.unit}` : "";
                return [
                    name ?? "Product",
                    `Cheapest: ${NUMBER.format(x)}${unit}`,
                    `Dearest: ${NUMBER.format(y)}${unit}`,
                ];
                },
            },
            },
        },
        },
    };
}

function buildConfig(stat) {
    switch (stat.chartType) {
        case "bar":
        return barConfig(stat);
        case "histogram":
        return histogramConfig(stat);
        case "scatter":
        return scatterConfig(stat);
        default:
        return null;
    }
}

// Draws one chart. The chart is destroyed whenever the statistic changes or
// the component unmounts, so an old chart can never stay on screen.
export default function StatisticChart({ stat }) {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const config = buildConfig(stat);
        if (!canvas || !config) return undefined;

        const chart = new Chart(canvas, config);
        return () => chart.destroy();
    }, [stat]);

    return (
        <div className="stats-chart-wrap">
        <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${stat.title}. ${stat.summary ?? ""} The same data is in the table below the chart.`}
        >
            Your browser cannot draw this chart. The same data is in the table below.
        </canvas>
        </div>
    );
}