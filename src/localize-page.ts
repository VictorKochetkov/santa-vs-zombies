import { language } from "./locale.ts";

document.documentElement.lang = language;
if (language === "en") {
  for (const node of document.querySelectorAll("[data-en]")) {
    node.textContent = node.getAttribute("data-en");
  }
  for (const attribute of ["title", "aria-label"]) {
    for (const node of document.querySelectorAll(`[data-en-${attribute}]`)) {
      node.setAttribute(attribute, node.getAttribute(`data-en-${attribute}`)!);
    }
  }
}
