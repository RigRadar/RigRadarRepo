const NUMBER = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 2 });

function withUnit(value, unit) {
    return unit ? `${NUMBER.format(value)} ${unit}` : NUMBER.format(value);
}

// Text version of the chart for screen readers and anyone who prefers numbers.
export default function StatisticTable({ stat }) {
    const { chartType, data, xLabel, yLabel, unit } = stat;
    let head = [];
    let rows = [];

    if (chartType === "bar") {
        head = [xLabel, unit ? `${yLabel} (${unit})` : yLabel];
        rows = (data.labels ?? []).map((label, i) => [label, NUMBER.format(data.values?.[i])]);
    } else if (chartType === "histogram") {
        head = [unit ? `${xLabel} (${unit})` : xLabel, yLabel];
        rows = (data.bins ?? []).map((b) => [
            b.to === null
                ? `${NUMBER.format(b.from)}+`
                : `${NUMBER.format(b.from)} to ${NUMBER.format(b.to)}`,
            NUMBER.format(b.count),
        ]);
    } else if (chartType === "scatter") {
        head = ["Product", `${xLabel}`, `${yLabel}`];   
        rows = (data.points ?? []).map((p) => [
        p.name ?? p.productId,
        withUnit(p.x, unit),
        withUnit(p.y, unit),
        ]);
    }

    if (rows.length === 0) return null;

    return (
        <details className="stats-details">
        <summary>View the data as a table</summary>
        <div className="stats-table-scroll">
            <table className="product-table stats-table">
            <caption className="sr-only">{stat.title}</caption>
            <thead>
                <tr>
                {head.map((h) => (
                    <th key={h} scope="col">
                    {h}
                    </th>
                ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((row, i) => (
                <tr key={i}>
                    {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                    ))}
                </tr>
                ))}
            </tbody>
            </table>
        </div>
        </details>
    );
}