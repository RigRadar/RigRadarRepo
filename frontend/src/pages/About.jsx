import usePageTitle from "../hooks/usePageTitle";

export default function About() {
  usePageTitle("About Us");

  return (
    <div>
      <h1>About Us</h1>

      <p className="block-text">
        RigRadar is a web application that helps people find and compare PC components across trusted retailers.
        For each listing it shows the retailer, product model, price, availability and a link to the product page.
      </p>

      <h2>AI Recommendation</h2>
      <p className="block-text">
        The star feature is an AI Recommendation: a user describes what they need in normal language
        (for example "a gaming graphics card under €400") and RigRadar recommends suitable products from its own
        stored hardware dataset. The AI only uses stored product data and never invents prices or hardware information.
      </p>

      <h2>The problem we are solving</h2>
      <p className="block-text">
        The same component is sold by many retailers at different prices. Users must check several
        sites for price and stock, which is slow, prices change often, retailers describe products inconsistently, and
        users without hardware knowledge struggle to match components to their needs and budget. With PC building costs
        rising, small savings across several purchases add up.
      </p>

      <h2>What success looks like</h2>
      <p className="block-text">
        A user can search, filter and compare components, see where each price came from and when it was
        collected, and receive a recommendation made only from products in the database.
      </p>
    </div>
  )
}
