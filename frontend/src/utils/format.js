const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export const formatPrice = (price) =>
  price == null ? "Price unavailable" : euro.format(price);

// The import script stores 0.0 when a rating is missing, so treat 0 as "no rating".
export const formatRating = (rating) =>
  rating ? `${Number(rating).toFixed(1)}/5` : "No rating";