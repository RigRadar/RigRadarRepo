// Sample data using the same field names as the products table.
// Replace with a fetch from GET /api/products once the API format is agreed.
export const sampleProducts = [
  {
    id: 1,
    product_id: "CPU-I7-8700",
    category: "CPU",
    name: "Intel Core i7-8700",
    architecture: "Coffee Lake",
    specs: "6 cores / 12 threads, 3.2 GHz base, LGA 1151, 65W",
    store_name: "Amazon",
    price: 175.28,
    avg_rating: 4.4,
    image_url: "",
    store_url: "https://www.amazon.ie/",
  },
  {
    id: 2,
    product_id: "CPU-I7-8700",
    category: "CPU",
    name: "Intel Core i7-8700",
    architecture: "Coffee Lake",
    specs: "6 cores / 12 threads, 3.2 GHz base, LGA 1151, 65W",
    store_name: "AliExpress",
    price: 117.66,
    avg_rating: 5.0,
    image_url: "",
    store_url: "https://www.aliexpress.com/",
  },
  {
    id: 3,
    product_id: "GPU-SAMPLE-1",
    category: "GPU",
    name: "Sample Graphics Card",
    architecture: "Universal",
    specs: "8 GB VRAM",
    store_name: "Sample Store",
    price: 399.0,
    avg_rating: 0.0, // 0.0 is what the import script stores when a rating is missing
    image_url: "",
    store_url: "",
  },
];