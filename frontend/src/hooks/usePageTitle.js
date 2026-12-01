import { useEffect } from "react";

// Gives every page its own browser tab title, which screen readers announce
// when the page changes (WCAG 2.4.2).
export default function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | RigRadar` : "RigRadar";
  }, [title]);
}
