// SEO: the JSON-LD shapes (lib/seo.ts), which pages use them, canonicals, the shared Open Graph
// defaults, the social image and the free-lesson count in llms.txt. Run: npm run test:seo
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { getAllLessons, isFreeLesson, isFreeLevel, isSampleLesson, LEVEL_INFO, LEVELS, levelToSlug } from "./lessons.ts";
import { LOCKED_CLASS } from "./lesson-preview.ts";
import { listReadings } from "./reading.ts";
import {
  breadcrumbList,
  faqPage,
  jsonLdString,
  lessonResource,
  levelCourse,
  openGraph,
  pageMetadata,
  readingResource,
  SITE_NAME,
  SITE_URL,
  type JsonLd,
} from "./seo.ts";

const src = (...p: string[]) => fs.readFileSync(path.join(process.cwd(), ...p), "utf8");

/** Every url / item / @id in the tree is an absolute site URL, and nothing is undefined or empty. */
function assertClean(value: unknown, where = "$"): void {
  assert.notEqual(value, undefined, `${where} is undefined`);
  if (typeof value === "string") {
    assert.ok(value.trim().length > 0, `${where} is empty`);
    return;
  }
  if (Array.isArray(value)) return value.forEach((v, i) => assertClean(v, `${where}[${i}]`));
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      assertClean(v, `${where}.${k}`);
      if (k === "url" || k === "item") assert.match(v as string, new RegExp(`^${SITE_URL}(/|$)`), `${where}.${k} must be an absolute site URL`);
    }
  }
}

function assertShape(ld: JsonLd, type: string, required: string[]) {
  assert.equal(ld["@context"], "https://schema.org");
  assert.equal(ld["@type"], type);
  for (const k of required) assert.ok(k in ld, `${type} needs ${k}`);
  assertClean(ld);
  assert.deepEqual(JSON.parse(jsonLdString(ld)), JSON.parse(JSON.stringify(ld)), "round-trips as JSON");
}

function assertBreadcrumbs(ld: JsonLd, names: string[]) {
  assertShape(ld, "BreadcrumbList", ["itemListElement"]);
  const items = ld.itemListElement as { "@type": string; position: number; name: string; item?: string }[];
  assert.deepEqual(items.map((i) => i.name), ["Home", ...names]);
  items.forEach((it, i) => {
    assert.equal(it["@type"], "ListItem");
    assert.equal(it.position, i + 1);
    assert.ok(it.item, `breadcrumb ${it.name} has a URL`);
  });
  assert.equal(items[0].item, `${SITE_URL}/`);
}

describe("JSON-LD shapes", () => {
  test("every lesson: LearningResource (not Course), free exactly for A1, A2 and the samples, part of its level's course", () => {
    const lessons = getAllLessons();
    assert.ok(lessons.length > 0);
    assert.equal(lessons.filter((l) => isSampleLesson(l.id)).map((l) => l.level).join(","), "B1,B2,C1,C2");
    for (const l of lessons) {
      const levelPath = `/lessons/${levelToSlug(l.level)}`;
      const free = isFreeLesson(l);
      const ld = lessonResource({
        title: l.title,
        description: l.description,
        level: l.level,
        type: l.type,
        path: l.href,
        free,
        lockedSelector: free ? undefined : `.${LOCKED_CLASS}`,
        course: { name: `${l.level} ${LEVEL_INFO[l.level].name} French`, path: levelPath },
      });
      assertShape(ld, "LearningResource", ["name", "description", "url", "educationalLevel", "isAccessibleForFree", "isPartOf", "provider"]);
      assert.equal(ld.isAccessibleForFree, l.level === "A1" || l.level === "A2" || isSampleLesson(l.id), l.id);
      assert.equal((ld.isPartOf as { "@type": string })["@type"], "Course");
      // Paid lessons: Google's paywalled-content markup, naming the locked part; free lessons have none.
      if (free) assert.equal(ld.hasPart, undefined, l.id);
      else assert.deepEqual(ld.hasPart, { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: ".lesson-locked" }, l.id);
    }
  });

  test("every reading text: LearningResource in French, free exactly when the text is free", () => {
    for (const r of listReadings()) {
      const free = r.access === "free";
      const ld = readingResource({
        title: r.title,
        description: r.description,
        level: r.level,
        path: r.href,
        words: r.words,
        free,
        lockedSelector: free ? undefined : `.${LOCKED_CLASS}`,
      });
      assertShape(ld, "LearningResource", ["name", "description", "url", "educationalLevel", "inLanguage", "isAccessibleForFree", "provider"]);
      assert.equal(ld.inLanguage, "fr");
      assert.equal(ld.isAccessibleForFree, free, r.id);
      if (free) assert.equal(ld.hasPart, undefined, r.id);
      else assert.deepEqual(ld.hasPart, { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: ".lesson-locked" }, r.id);
    }
  });

  test("every level: a Course whose parts are its lessons", () => {
    const lessons = getAllLessons();
    for (const level of LEVELS) {
      const own = lessons.filter((l) => l.level === level);
      const ld = levelCourse({
        name: `${level} ${LEVEL_INFO[level].name} French`,
        description: LEVEL_INFO[level].summary,
        level,
        path: `/lessons/${levelToSlug(level)}`,
        free: isFreeLevel(level),
        lessons: own.map((l) => ({ title: l.title, path: l.href })),
      });
      assertShape(ld, "Course", ["name", "description", "provider", "hasPart", "isAccessibleForFree"]);
      assert.equal((ld.hasPart as unknown[]).length, own.length);
      assert.equal((ld.provider as { name: string }).name, SITE_NAME);
    }
  });

  test("BreadcrumbList: positions from 1, Home first, every item linked", () => {
    assertBreadcrumbs(breadcrumbList([{ name: "Lessons", path: "/lessons" }, { name: "A1 Beginner", path: "/lessons/a1" }]), ["Lessons", "A1 Beginner"]);
  });

  test("FAQPage: one Question with an Answer per item", () => {
    const ld = faqPage([{ question: "Q?", answer: "A." }]);
    assertShape(ld, "FAQPage", ["mainEntity"]);
    assert.deepEqual(ld.mainEntity, [{ "@type": "Question", name: "Q?", acceptedAnswer: { "@type": "Answer", text: "A." } }]);
  });

  test("the script text can't close its tag", () => {
    assert.ok(!jsonLdString(faqPage([{ question: "</script><b>", answer: "x" }])).includes("<"));
  });
});

describe("pages", () => {
  const page = (route: string) => src("app", ...route.split("/").filter(Boolean), "page.tsx");

  test("lesson, level, reading and verb pages render their JSON-LD with an accurate isAccessibleForFree", () => {
    const lesson = page("lessons/[level]/[slug]");
    assert.ok(!/"@type":\s*"Course"/.test(lesson), "a lesson isn't a Course");
    assert.match(lesson, /lessonResource\(/);
    assert.match(lesson, /const free = isFreeLesson\(meta\);/);
    assert.match(lesson, /lockedSelector: free \? undefined : `\.\$\{LOCKED_CLASS\}`/);
    assert.match(lesson, /breadcrumbList\(/);
    const level = page("lessons/[level]");
    assert.match(level, /levelCourse\(/);
    assert.match(level, /free: isFreeLevel\(level\.level\)/);
    assert.match(level, /breadcrumbList\(/);
    const reading = page("reading/[level]/[slug]");
    assert.match(reading, /readingResource\(/);
    assert.match(reading, /const free = meta\.access === "free";/);
    assert.match(reading, /lockedSelector: free \? undefined : `\.\$\{LOCKED_CLASS\}`/);
    assert.match(reading, /breadcrumbList\(/);
    assert.match(page("conjugation/[slug]"), /breadcrumbList\(/);
    for (const p of ["lessons/[level]/[slug]", "lessons/[level]", "reading/[level]/[slug]", "conjugation/[slug]", "pricing"]) {
      assert.match(page(p), /<JsonLd data=\{/, `${p} renders <JsonLd>`);
    }
  });

  test("pricing: FAQPage from the same list the page shows, with at least 5 questions", () => {
    const p = page("pricing");
    assert.match(p, /const FAQ_JSON_LD = faqPage\(\s*FAQ\.map/);
    assert.match(p, /\{FAQ\.map\(\(item\) =>/);
    assert.ok((p.match(/question: "/g) ?? []).length >= 5);
  });

  test("canonicals on every indexable page", () => {
    for (const p of ["", "lessons", "lessons/[level]", "pricing", "practice", "terms", "privacy", "refund", "conjugation", "placement", "reading", "tenses"]) {
      assert.match(page(p), /pageMetadata\(|canonical:/, `${p || "home"} has a canonical`);
    }
    for (const p of ["lessons/[level]/[slug]", "reading/[level]/[slug]", "conjugation/[slug]"]) assert.match(page(p), /canonical:/, p);
  });

  test("/lessons has its own description", () => {
    assert.match(page("lessons"), /description:\s*"French lessons for English speakers/);
  });

  test("no page replaces the site's openGraph: every page-level openGraph goes through openGraph()", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.tsx?$/.test(e.name) && e.name !== "layout.tsx") files.push(f);
      }
    };
    walk(path.join(process.cwd(), "app"));
    for (const f of files) assert.ok(!/openGraph:\s*\{/.test(fs.readFileSync(f, "utf8")), `${path.relative(process.cwd(), f)} sets openGraph without openGraph()`);
  });
});

describe("Open Graph", () => {
  test("openGraph() keeps siteName, locale and the image, and lets the page override the rest", () => {
    const og = openGraph({ title: "T", url: "/x", type: "article" }) as Record<string, unknown>;
    assert.equal(og.siteName, SITE_NAME);
    assert.equal(og.locale, "en_US");
    assert.equal(og.type, "article");
    assert.equal(og.title, "T");
    assert.deepEqual((og.images as { url: string }[]).map((i) => i.url), ["/opengraph-image"]);
    const m = pageMetadata({ title: "T", description: "D", path: "/p" });
    assert.deepEqual(m.alternates, { canonical: "/p" });
    assert.equal((m.openGraph as Record<string, unknown>).siteName, SITE_NAME);
  });

  test("the social image is 1200×630, with the site's text and fonts", () => {
    const og = src("app", "opengraph-image.tsx");
    assert.match(og, /size = \{ width: 1200, height: 630 \}/);
    assert.ok(og.includes("French Properly") && og.includes("Learn French properly, from A1 to C2"));
    for (const f of ["fraunces-latin-600.woff", "inter-latin-400.woff"]) {
      assert.ok(og.includes(f), f);
      assert.equal(fs.readFileSync(path.join(process.cwd(), "assets", "fonts", f)).subarray(0, 4).toString(), "wOFF", `${f} is WOFF (ImageResponse can't read WOFF2)`);
    }
    assert.match(src("app", "layout.tsx"), /twitter: \{ card: "summary_large_image" \}/);
  });
});

test("llms.txt gives one free-lesson count, and it's the number of A1 and A2 lessons", () => {
  const llms = src("public", "llms.txt");
  const free = getAllLessons().filter((l) => isFreeLevel(l.level)).length;
  const counts = [...llms.matchAll(/(\d+)\+? (?:Free|free|introductory|comprehensive) [Ll]essons|over (\d+) [a-z ]*lessons/g)];
  assert.equal(counts.length, 1, `one count, found: ${counts.map((m) => m[0]).join(" | ")}`);
  assert.equal(counts[0][0], `${free} Free Lessons`);
  // The /pricing FAQ gives the same count (Prompt 132).
  assert.match(src("app", "pricing", "page.tsx"), new RegExp(`complete all ${free} introductory lessons`));
});
