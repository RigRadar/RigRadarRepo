const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export const formatPrice = (price) =>
  price == null ? "Price unavailable" : euro.format(price);

export const formatRating = (rating) =>
  rating ? `${Number(rating).toFixed(1)}/5` : "No rating";