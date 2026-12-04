/*
 * contents.js — the "On this page" contents menu of the inner pages
 * (Methods, Data).
 *
 * Marks the section being read (the last one whose heading has scrolled past
 * the top third of the screen), with aria-current so screen readers announce
 * it too. Each menu link's href is the id of its section, e.g. "#downloads".
 */

export function markContents() {
  const links = [...document.querySelectorAll(".contents a")];
  const sections = links.map((link) => document.querySelector(link.getAttribute("href")));

  function markCurrent() {
    const line = window.innerHeight / 3;
    // The first section counts as current until another one reaches the line;
    // at the bottom of the page, mark the last section (which may be too short
    // to reach the top third on tall screens).
    let current = 0;
    if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      current = sections.length - 1;
    } else {
      sections.forEach((section, i) => {
        if (section.getBoundingClientRect().top <= line) current = i;
      });
    }
    links.forEach((link, i) => {
      if (i === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  window.addEventListener("scroll", markCurrent, { passive: true });
  window.addEventListener("resize", markCurrent);
  markCurrent();
}
