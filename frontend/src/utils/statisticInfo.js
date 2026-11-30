// Plain-language text for each statistic, keyed by the id the API returns.
// This is explanatory wording only. Every number on screen comes from the API.
// An unknown id still works and falls back to the title and summary from the API.

export const MIN_PRODUCTS = 3; // fewer products than this = "too little data"

export const CATEGORIES = [
    "CPU",
    "GPU",
    "RAM",
    "Motherboard",
    "PSU",
    "Wi-Fi Card",
    "CPU Cooler",
    "Case",
    "SSD",
    "Case Fan",
];

const INFO = {
    "avg-price-by-category": {
        description: "Which kinds of part cost the most on average.",
        explanation:
        "Each bar is the average price of one category. A product counts once, at its cheapest saved price.",
    },
    "price-distribution": {
        description: "How prices are spread across products in a category.",
        explanation:
        "Each bar counts how many products fall inside a price range. Taller bars are the most common prices. Pick a category to focus on it.",
    },
    "brand-comparison": {
        description: "Average price of each brand for CPUs or GPUs.",
        explanation:
        "Each bar is the average price of one brand within the chosen category. A product counts once, at its cheapest saved price.",
        categoryOptions: ["CPU", "GPU"],
        defaultCategory: "CPU",
    },
    "store-gap-by-category": {
        description: "How much more the dearest store charges than the cheapest.",
        explanation:
        "For products sold in more than one store, each bar is the average percentage gap between the cheapest and the dearest store in that category.",
    },
    "store-gap-scatter": {
        description: "Does the store you pick change what you pay?",
        explanation:
        "Each dot is one product sold in two or more stores. Across is its cheapest store price, up is its dearest store price. Dots on the dashed line cost the same everywhere. The higher a dot is above the line, the more you overpay at the dearest store.",
    },
};

export function infoFor(id) {
    return INFO[id] ?? { description: "", explanation: "" };
}