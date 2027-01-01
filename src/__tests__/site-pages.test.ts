import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const SITE_URL = "https://ajazz-ak820.github.io/";

function parsePage(path: string): Document {
  return new DOMParser().parseFromString(readFileSync(path, "utf8"), "text/html");
}

const PAGES = [
  { path: "index.html", url: SITE_URL },
  { path: "about/index.html", url: `${SITE_URL}about/` },
];

test.each(PAGES)("$path tells crawlers its address and what it is about", ({ path, url }) => {
  const page = parsePage(path);

  expect(page.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(url);
  expect(page.querySelector('meta[name="description"]')?.getAttribute("content")).toBeTruthy();
});

test("the sitemap lists every page, and robots.txt points to it", () => {
  const sitemap = readFileSync("public/sitemap.xml", "utf8");
  const listedUrls = Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]);

  expect(listedUrls).toEqual(PAGES.map((page) => page.url));
  expect(readFileSync("public/robots.txt", "utf8")).toContain(`Sitemap: ${SITE_URL}sitemap.xml`);
});

test("the about page can be read without JavaScript", () => {
  const page = parsePage("about/index.html");

  expect(page.querySelector("script")).toBeNull();
  expect(page.querySelector("h1")?.textContent).toMatch(/AJAZZ AK820 Pro/);
});

test("the about page names experimental key remapping, and that macros cannot be recorded", () => {
  const text = parsePage("about/index.html").body.textContent?.replace(/\s+/g, " ");

  expect(text).toMatch(/experimental key remapping/i);
  expect(text).toContain("cannot record macros");
  expect(text).not.toContain("cannot remap keys");
});
