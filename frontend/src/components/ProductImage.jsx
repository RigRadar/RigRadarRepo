import { useState } from "react";

const PLACEHOLDER_DIR = "/placeholders";
const PLACEHOLDER_EXT = "png";

const NEXT_STAGE = { product: "category", category: "default", default: "none" };

function categorySlug(category) {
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

function ImageWithFallback({ name, imageUrl, slug, lazy }) {
    const [stage, setStage] = useState(imageUrl ? "product" : "category");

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
            referrerPolicy="no-referrer"
            className={`product-card-img${isPlaceholder ? " is-placeholder" : ""}`}
            onError={() => setStage((s) => NEXT_STAGE[s] ?? "none")}
        />
    );
}

export default function ProductImage({ product, lazy = false }) {
    const { name, category, imageUrl } = product;
    const slug = categorySlug(category);

    return (
        <ImageWithFallback
        key={`${imageUrl ?? ""}|${slug}`}
        name={name}
        imageUrl={imageUrl}
        slug={slug}
        lazy={lazy}
        />
    );
}