import { useEffect, useState } from "react";

// Put one image per category in frontend/public/placeholders/, named after the
// category in lowercase with dashes (CPU -> cpu.png, "Graphics Card" ->
// graphics-card.png), plus a default.png for any category without its own.
const PLACEHOLDER_DIR = "/placeholders";
const PLACEHOLDER_EXT = "png";

export function categorySlug(category) {
    return String(category ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function sourceFor(stage, imageUrl, slug) {
    if (stage === "product") return imageUrl;
    if (stage === "category" && slug) return `${PLACEHOLDER_DIR}/${slug}.${PLACEHOLDER_EXT}`;
    return `${PLACEHOLDER_DIR}/default.${PLACEHOLDER_EXT}`;
}

// Fallback chain: product image -> category placeholder -> default placeholder
// -> short text. Each step is tried only when the one before it is missing
// or fails to load.
export default function ProductImage({ product, lazy = false }) {
    const { name, category, imageUrl } = product;
    const slug = categorySlug(category);
    const firstStage = imageUrl ? "product" : "category";
    const [stage, setStage] = useState(firstStage);

    useEffect(() => {
        setStage(firstStage);
    }, [firstStage, imageUrl, slug]);

    const next = { product: "category", category: "default", default: "none" };
    const advance = () => setStage((s) => next[s] ?? "none");

    if (stage === "none") {
        return (
        <span className="muted" role="img" aria-label="No image is available">
            No image available
        </span>
        );
    }

    const isPlaceholder = stage !== "product";
    const altName = name || "this product";

    return (
    <img
        key={stage}
        src={sourceFor(stage, imageUrl, slug)}
        alt={isPlaceholder ? `No image available for ${altName}` : altName}
        loading={lazy ? "lazy" : undefined}
        className={`product-card-img${isPlaceholder ? " is-placeholder" : ""}`}
        onError={advance}
    />
    );
}