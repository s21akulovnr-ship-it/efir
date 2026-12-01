// ============================================================
// EFIR ENGINE 5.9
// Cloudflare Workers + D1 + Workers AI
// Редакционная система «Бантики»
// ============================================================

const VERSION = "5.10";
const MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";

const MAX_AGE_DAYS = 3;
const MAX_PER_SOURCE = 2;
const MAX_PER_TOPIC = 6;
const EDITORIAL_LIMIT = 20;
const SCREEN_PER_RUN = 2;
const HTML_ARTICLES_PER_RUN = 1;
const MAX_AI_ATTEMPTS = 3;
const AI_RETRY_ATTEMPTS = 2;
const APPROVAL_THRESHOLD = 82;
const FETCH_TIMEOUT = 12000;
const MAX_DESCRIPTION_LENGTH = 5000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization"
};

const TOPICS = [
  "science", "space", "animals", "plants", "engineering", "technology",
  "history", "culture", "food", "sport", "records", "travel", "business",
  "social", "people", "human_abilities", "humor", "mysteries", "curiosities"
];

const SOURCES = [
  { name: "ScienceDaily — Top Science", url: "https://www.sciencedaily.com/rss/top/science.xml", type: "rss", category: "science" },
  { name: "ScienceDaily — Strange & Offbeat", url: "https://www.sciencedaily.com/rss/strange_offbeat.xml", type: "rss", category: "curiosities" },
  { name: "NASA — Breaking News", url: "https://www.nasa.gov/rss/dyn/breaking_news.rss", type: "rss", category: "space" },
  { name: "Quanta Magazine", url: "https://api.quantamagazine.org/feed/", type: "rss", category: "science" },
  { name: "Афиша Daily", url: "https://daily.afisha.ru/export/rss/google_newsstand/", type: "rss", category: "culture" },
  { name: "Рамблер Weekend — Безумный мир", url: "https://weekend.rambler.ru/crazy-world/", type: "html", category: "curiosities" },
  { name: "Нож", url: "https://knife.media/category/news/", type: "html", category: "culture" },
  { name: "Gorilla Gazette", url: "https://gorillagazette.co.uk/feed.xml", type: "rss", category: "curiosities" },
  { name: "IFLScience", url: "https://www.iflscience.com/latest/", type: "html", category: "science" },
  { name: "Atlas Obscura", url: "https://www.atlasobscura.com/feeds/latest", type: "rss", category: "curiosities" },
  { name: "Mental Floss", url: "https://www.mentalfloss.com/rss.xml", type: "rss", category: "curiosities" },
  { name: "Unusual Russia", url: "https://unusualrussia.com/", type: "html", category: "curiosities" }
];

const EDITORIAL_RULES = `
Редакционный стандарт «Бантики». Выбирай только достоверные, необычные, удивительные,
забавные или по-настоящему познавательные истории, вызывающие желание прочитать материал.
Важен сюжет и содержательная ценность, а не формальная тема. Нужны конкретика,
проверяемость и реальная новизна. Не додумывай факты, которых нет в тексте статьи.

Можно: удивительная наука; космос и поиск жизни; необычные животные без описания
смерти и страданий; растения; необычные человеческие истории и добрые поступки;
рекорды; реальные курьёзы; археология и история с новой находкой или новыми сведениями;
культура; необычные места с интересной историей; технологии и инженерия; еда;
спорт; социальные инициативы и эксперименты; необычный бизнес; человеческие
способности; юмор и загадки, имеющие рациональное объяснение.

Строго запрещено: погода; болезни, диагнозы и обычная медицина; смерть или страдания
животных и обычные истории спасения животных; обычная криминальная хроника, аварии,
драки и катастрофы; тарифы, цены, коммунальные услуги и транспортная рутина;
сплетни и обычная светская хроника; рутинная политика, выборы, парламент и законы;
красивые места без содержательной истории; финансовые отчёты, биржи и корпоративные
показатели; мистика, паранормальное, НЛО без доказательств, экстрасенсы, магия,
конспирология и псевдонаука; псевдосенсации и обычные новости с сенсационными
заголовками. Старое событие допустимо только при новой находке или существенных
новых сведениях. Если материал слабый или данных мало — отклоняй.
`;

const TECHNICAL_TITLE_PATTERNS = [
  /^subscribe\b/i, /^sign in\b/i, /^login\b/i, /^newsletter\b/i,
  /^advertisement\b/i, /^watch now\b/i, /^read more\b/i,
  /^подписаться\b/i, /^войти\b/i, /^реклама\b/i, /^читать далее\b/i
];

const FORBIDDEN_PATTERNS = [
  /погод|прогноз погоды|штормовое предупреждение|температур[аы]/i,
  /диагноз|симптом|лечение|лекарств|препарат|вакцин|эпидеми|заболеван|болезн/i,
  /умер[лао]? животн|погиб[лоа]? животн|смерт[ьи].{0,30}животн|жесток.{0,20}животн/i,
  /спасли кот|спасли соб|эвакуир.{0,30}животн/i,
  /убийств|ограблен|похищен|нападен|арестован|дтп|авари[яи]|пожар.{0,30}пострад/i,
  /тариф|коммунальн|стоимость проезда|подорожал|цены на бензин/i,
  /выборы|депутат|парламент|законопроект|госдум|политическ|президент заявил/i,
  /акции выросли|бирж|квартальн.{0,20}отчёт|выручка компании|финансов.{0,20}показател/i,
  /гороскоп|астролог|экстрасенс|магическ|паранормал|инопланетян.{0,20}якобы|теория заговора/i,
  /скандал в семье|роман звезд|рассталась с|личная жизнь певиц/i
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" }
  });
}
function safeString(v) { return v == null ? "" : String(v); }
function cleanText(v) {
  return decodeEntities(safeString(v).replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}
function decodeEntities(s) {
  return safeString(s)
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
function getDate(v) {
  const d = v ? new Date(v) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
function hostname(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}
function absoluteUrl(href, base) {
  try { return new URL(href, base).href; } catch { return ""; }
}
function validArticleUrl(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && !/\.(jpg|jpeg|png|gif|webp|svg|pdf|zip)$/i.test(u.pathname);
  } catch { return false; }
}
async function fetchText(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; EFIRBot/5.10)", ...headers },
      signal: controller.signal,
      redirect: "follow"
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return { text: await response.text(), finalUrl: response.url || url, status: response.status };
  } finally { clearTimeout(timer); }
}
function getLimit(url, fallback = 100) {
  const n = Number(new URL(url).searchParams.get("limit"));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 500) : fallback;
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function parseRSS(xml, baseUrl, maxItems = 6) {
  const out = [];
  const re = /<(item|entry)\b[\s\S]*?<\/\1>/gi;
  let match;
  let inspected = 0;
  while ((match = re.exec(xml)) && out.length < maxItems && inspected < maxItems * 3) {
    inspected++;
    const block = match[0];
    const read = (...names) => {
      for (const name of names) {
        const safeName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const tag = new RegExp(`<${safeName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safeName}\\s*>`, "i");
        const m = block.match(tag);
        if (m) return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim();
      }
      return "";
    };
    const linkTag = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);
    const linkText = read("link");
    const url = absoluteUrl(linkTag?.[1] || linkText || read("guid", "id"), baseUrl);
    const title = cleanText(read("title"));
    const description = cleanText(read("content:encoded", "description", "summary", "content"));
    const date = read("pubDate", "published", "updated", "dc:date");
    if (title && validArticleUrl(url)) {
      out.push({ title, description: description.slice(0, MAX_DESCRIPTION_LENGTH), url, published_at: getDate(date) });
    }
  }
  return out;
}

function extractLinks(html, baseUrl) {
  const out = [];
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 80) {
    const url = absoluteUrl(m[1], baseUrl);
    const title = cleanText(m[2]);
    if (!title || title.length < 24 || !validArticleUrl(url)) continue;
    if (hostname(url) !== hostname(baseUrl)) continue;
    if (/\/(tag|category|author|search|page|login|about|contact)\//i.test(new URL(url).pathname)) continue;
    if (out.some(x => x.url === url)) continue;
    out.push({ title: title.slice(0, 300), url });
  }
  return out;
}
function getMeta(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "i");
  return cleanText(html.match(re1)?.[1] || html.match(re2)?.[1] || "");
}
function extractArticle(html, url, fallbackTitle = "") {
  const title = getMeta(html, "og:title") || cleanText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]) || fallbackTitle;
  let description = getMeta(html, "og:description") || getMeta(html, "description");
  if (!description) {
    const article = html.match(/<article\b[\s\S]*?<\/article>/i)?.[0] || html;
    const paragraphs = [...article.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map(m => cleanText(m[1])).filter(x => x.length > 60);
    description = paragraphs.slice(0, 12).join("\n\n");
  }
  return { title: cleanText(title), description: cleanText(description).slice(0, MAX_DESCRIPTION_LENGTH), url };
}

async function getTableColumns(db, table) {
  const result = await db.prepare(`PRAGMA table_info(${table})`).all();
  return new Set((result.results || []).map(x => x.name));
}
async function ensureSchema(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, url TEXT, type TEXT,
    category TEXT, active INTEGER DEFAULT 1, last_checked TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT, source_id INTEGER, title TEXT,
    description TEXT, url TEXT, published_at TEXT, collected_at TEXT,
    category TEXT, editorial_status TEXT DEFAULT 'pending',
    editorial_score INTEGER DEFAULT 0, editorial_reason TEXT,
    editorial_title_ru TEXT, title_ru TEXT, summary_ru TEXT,
    editorial_topic TEXT, editorial_attempts INTEGER DEFAULT 0, retry_after TEXT,
    duplicate_of INTEGER, canonical_url TEXT
  )`).run();

  const migrations = {
    sources: {
      name: "TEXT", url: "TEXT", type: "TEXT", category: "TEXT",
      active: "INTEGER DEFAULT 1", last_checked: "TEXT"
    },
    articles: {
      source_id: "INTEGER", title: "TEXT", description: "TEXT", url: "TEXT",
      published_at: "TEXT", collected_at: "TEXT", category: "TEXT",
      editorial_status: "TEXT DEFAULT 'pending'", editorial_score: "INTEGER DEFAULT 0",
      editorial_reason: "TEXT", editorial_title_ru: "TEXT", title_ru: "TEXT",
      summary_ru: "TEXT", editorial_topic: "TEXT",
      editorial_attempts: "INTEGER DEFAULT 0", retry_after: "TEXT", duplicate_of: "INTEGER",
      canonical_url: "TEXT"
    }
  };
  for (const [table, cols] of Object.entries(migrations)) {
    const existing = await getTableColumns(db, table);
    for (const [column, type] of Object.entries(cols)) {
      if (!existing.has(column)) await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run();
    }
  }
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_articles_editorial ON articles(editorial_status, retry_after)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_articles_source ON articles(source_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_articles_canonical_url ON articles(canonical_url)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_articles_url ON articles(url)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_articles_source_title_date ON articles(source_id,title,published_at)").run();
}
async function ensureSources(db) {
  for (const source of SOURCES) {
    await db.prepare(`INSERT INTO sources (name,url,type,category,active)
      SELECT ?,?,?,?,1 WHERE NOT EXISTS (SELECT 1 FROM sources WHERE url = ?)`)
      .bind(source.name, source.url, source.type, source.category, source.url).run();
  }
}
async function getActiveSources(db) {
  const r = await db.prepare("SELECT * FROM sources WHERE active = 1 ORDER BY id").all();
  return r.results || [];
}

// Миграции и заполнение источников выполняются один раз на изолят Worker,
// а не повторяются при каждом HTTP-запросе.
let initializationPromise = null;
async function ensureReady(db) {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await ensureSchema(db);
      await ensureSources(db);
    })().catch(error => {
      initializationPromise = null;
      throw error;
    });
  }
  await initializationPromise;
}

async function saveArticle(db, source, item) {
  if (!item.title || !item.url || !validArticleUrl(item.url)) return false;

  const normalizedUrl = normalizeArticleUrl(item.url);
  const published = item.published_at ? getDate(item.published_at) : null;

  // Индексированная проверка по канонической ссылке и исходному адресу.
  const byUrl = await db.prepare(`SELECT id FROM articles
    WHERE canonical_url = ? OR url = ? LIMIT 1`)
    .bind(normalizedUrl, item.url).first();
  if (byUrl) return false;

  // Защита старых записей до завершения фонового заполнения canonical_url.
  // Сравниваем только точный заголовок в пределах близкого времени и того же источника.
  const byTitle = await db.prepare(`SELECT id FROM articles
    WHERE source_id = ? AND title = ? AND (
      (? IS NOT NULL AND published_at IS NOT NULL
        AND ABS(julianday(published_at) - julianday(?)) <= 3)
      OR (? IS NULL AND collected_at >= datetime('now', '-1 day'))
    ) LIMIT 1`)
    .bind(source.id, item.title.slice(0, 500), published, published, published).first();
  if (byTitle) return false;

  await db.prepare(`INSERT INTO articles
    (source_id,title,description,url,published_at,collected_at,category,editorial_status,
     editorial_attempts,duplicate_of,canonical_url)
    VALUES (?,?,?,?,?,?,?,'pending',0,NULL,?)`)
    .bind(source.id, item.title.slice(0, 500),
      (item.description || "").slice(0, MAX_DESCRIPTION_LENGTH), item.url,
      published, new Date().toISOString(), source.category || "curiosities", normalizedUrl).run();
  return true;
}

function blankStats() {
  return { checked: 0, links_found: 0, pages_opened: 0, added: 0, duplicates: 0, errors: 0 };
}
async function collectOneSource(db, source, maxNew = 15) {
  const stats = blankStats();
  if (maxNew <= 0) return stats;
  try {
    const listing = await fetchText(source.url);
    stats.checked = 1;
    let candidates = [];
    if (source.type === "rss") candidates = parseRSS(listing.text, listing.finalUrl, 6);
    else candidates = extractLinks(listing.text, listing.finalUrl).slice(0, HTML_ARTICLES_PER_RUN);
    candidates = candidates.slice(0, 6);
    stats.links_found = candidates.length;
    for (const candidate of candidates) {
      if (stats.added >= maxNew) break;
      try {
        let item = candidate;
        if (source.type === "html") {
          const page = await fetchText(candidate.url);
          stats.pages_opened++;
          item = extractArticle(page.text, page.finalUrl, candidate.title);
          if (!item.description || item.description.length < 80) continue;
        }
        if (item.published_at && Date.now() - new Date(item.published_at).getTime() > MAX_AGE_DAYS * 86400000) continue;
        if (await saveArticle(db, source, item)) stats.added++;
        else stats.duplicates++;
      } catch (e) { stats.errors++; }
    }
  } catch (e) { stats.errors++; stats.last_error = safeString(e.message || e); }
  await db.prepare("UPDATE sources SET last_checked = ? WHERE id = ?")
    .bind(new Date().toISOString(), source.id).run();
  return stats;
}
async function getSourceCursor(db, sourceCount) {
  if (!sourceCount) return 0;
  const row = await db.prepare("SELECT value FROM settings WHERE key='source_cursor'").first().catch(() => null);
  const n = Number(row?.value || 0);
  return Number.isFinite(n) ? ((n % sourceCount) + sourceCount) % sourceCount : 0;
}
async function setSourceCursor(db, value) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`).run();
  await db.prepare(`INSERT INTO settings(key,value) VALUES('source_cursor',?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(String(value)).run();
}
async function collectNext(db, maxNew = 2, maxSources = 1) {
  const sources = await getActiveSources(db);
  const stats = blankStats();
  if (!sources.length) return stats;
  let cursor = await getSourceCursor(db, sources.length);
  let visited = 0;
  const sourceBudget = Math.max(1, Math.min(sources.length, Number(maxSources) || 1));
  while (visited < sourceBudget && stats.added < maxNew) {
    const source = sources[cursor];
    const part = await collectOneSource(db, source, maxNew - stats.added);
    for (const k of ["checked", "links_found", "pages_opened", "added", "duplicates", "errors"]) stats[k] += part[k] || 0;
    visited++;
    cursor = (cursor + 1) % sources.length;
  }
  await setSourceCursor(db, cursor);
  return stats;
}

function topicFallback(category) {
  return TOPICS.includes(category) ? category : "curiosities";
}
function preScreenArticle(article) {
  const text = `${article.title || ""} ${article.description || ""}`;
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(text)) return { allowed: false, topic: "curiosities", reason: "Запрещённая редакционная тема" };
  }
  if ((article.title || "").length < 18 || TECHNICAL_TITLE_PATTERNS.some(p => p.test(article.title || ""))) {
    return { allowed: false, topic: topicFallback(article.category), reason: "Технический или неполный заголовок" };
  }
  if ((article.description || "").length < 80) {
    return { allowed: false, topic: topicFallback(article.category), reason: "Недостаточно информации для проверки" };
  }
  return { allowed: true, topic: topicFallback(article.category), reason: "" };
}
function extractAIText(result) {
  if (typeof result === "string") return result;
  if (result?.response) return result.response;
  if (result?.result?.response) return result.result.response;
  return JSON.stringify(result || {});
}
function extractJsonObjects(text) {
  const found = [];
  let start = -1, depth = 0, inString = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (start < 0) { if (c === "{") { start = i; depth = 1; } continue; }
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      found.push(text.slice(start, i + 1));
      start = -1;
    }
  }
  return found;
}
function isPlaceholder(s) {
  const v = safeString(s).trim().toLowerCase().replace(/[.!…]+$/g, "");
  return !v || /^(заголовок|заголовок статьи|название|название статьи|title|text|текст|неизвестно|нет данных|без названия|n\/a|none|null|undefined|перевод)$/i.test(v);
}
function hasRussianText(s) { return /[А-Яа-яЁё]{3,}/.test(safeString(s)); }
function validateAIObject(obj) {
  if (!obj || typeof obj !== "object") return null;
  const score = Math.max(0, Math.min(100, Number(obj.score) || 0));
  const approved = obj.approved === true || obj.accepted === true;
  const reason = safeString(obj.reason).slice(0, 1000);
  const topic = TOPICS.includes(obj.topic) ? obj.topic : "curiosities";
  const title = safeString(obj.title_ru || obj.editorial_title_ru).trim();
  const summary = safeString(obj.summary_ru || obj.translation).trim();
  if (isPlaceholder(title) || !hasRussianText(title) || isPlaceholder(summary) || !hasRussianText(summary) || summary.length < 40) return null;
  return { score, approved: approved && score >= APPROVAL_THRESHOLD, reason, topic, title_ru: title.slice(0, 300), summary_ru: summary.slice(0, 3000) };
}
function parseAIJson(text) {
  for (const candidate of extractJsonObjects(text)) {
    try {
      const value = validateAIObject(JSON.parse(candidate));
      if (value) return value;
    } catch {}
  }
  try { return validateAIObject(JSON.parse(text)); } catch { return null; }
}
async function callAI(env, prompt) {
  if (!env.AI) throw new Error("Workers AI binding AI is missing");
  const result = await env.AI.run(MODEL, {
    messages: [
      { role: "system", content: "Ты строгий русскоязычный редактор. Отвечай только одним корректным JSON-объектом, без Markdown." },
      { role: "user", content: prompt }
    ],
    max_tokens: 900,
    temperature: 0.15
  });
  return extractAIText(result);
}
async function aiJson(env, prompt) {
  let last = "";
  for (let i = 0; i < AI_RETRY_ATTEMPTS; i++) {
    last = await callAI(env, prompt);
    const parsed = parseAIJson(last);
    if (parsed) return parsed;
    await sleep(300);
  }
  throw new Error("AI returned invalid JSON: " + last.slice(0, 300));
}
async function screenArticle(env, article) {
  const rule = preScreenArticle(article);
  if (!rule.allowed) return {
    approved: false, score: 0, topic: rule.topic, reason: rule.reason,
    title_ru: "", summary_ru: ""
  };
  const prompt = `${EDITORIAL_RULES}

Проверь статью. Не выдумывай факты и не оценивай только по заголовку.
Верни JSON строго такой структуры:
{"approved":true,"score":0,"reason":"краткое объяснение по-русски","topic":"одно значение из списка","title_ru":"точный привлекательный русский заголовок","summary_ru":"краткое русское изложение фактов"}

Если материал не подходит, approved=false и score ниже ${APPROVAL_THRESHOLD}.
Допустимые topic: ${TOPICS.join(", ")}.
Заголовок не должен обещать того, чего нет в статье.

Заголовок: ${article.title}
Описание: ${article.description}`;
  return await aiJson(env, prompt);
}
async function markEditorialError(db, article, error) {
  const attempts = Number(article.editorial_attempts || 0) + 1;
  const retry = attempts >= MAX_AI_ATTEMPTS ? null : new Date(Date.now() + attempts * 3600000).toISOString();
  await db.prepare(`UPDATE articles SET editorial_status=?, editorial_attempts=?, retry_after=?, editorial_reason=?
    WHERE id=?`).bind(attempts >= MAX_AI_ATTEMPTS ? "error" : "pending",
    attempts, retry, safeString(error).slice(0, 1000), article.id).run();
}
async function saveEditorialDecision(db, article, decision) {
  await db.prepare(`UPDATE articles SET editorial_status=?, editorial_score=?, editorial_reason=?,
    editorial_title_ru=?, title_ru=?, summary_ru=?, editorial_topic=?, editorial_attempts=0, retry_after=NULL
    WHERE id=?`)
    .bind(decision.approved ? "approved" : "rejected", decision.score, decision.reason,
      decision.title_ru || null, decision.title_ru || null, decision.summary_ru || null,
      decision.topic, article.id).run();
}
async function processEditorialQueue(db, env, limit = SCREEN_PER_RUN) {
  const stats = { checked: 0, approved: 0, rejected: 0, errors: 0 };
  const safeLimit = Math.max(1, Math.min(2, Number(limit) || 1));
  const rows = await db.prepare(`SELECT * FROM articles
    WHERE editorial_status='pending' AND (retry_after IS NULL OR retry_after <= ?)
    ORDER BY collected_at ASC LIMIT ?`).bind(new Date().toISOString(), safeLimit).all();
  for (const article of rows.results || []) {
    stats.checked++;
    try {
      const decision = await screenArticle(env, article);
      await saveEditorialDecision(db, article, decision);
      if (decision.approved) stats.approved++; else stats.rejected++;
    } catch (e) {
      stats.errors++;
      await markEditorialError(db, article, e.message || e);
    }
  }
  return stats;
}
async function retryEditorialErrors(db) {
  const r = await db.prepare(`UPDATE articles SET editorial_status='pending', editorial_attempts=0, retry_after=NULL
    WHERE editorial_status='error' AND editorial_attempts < ?`).bind(MAX_AI_ATTEMPTS).run();
  return r.meta?.changes || 0;
}
async function rescreenArticles(db, env, limit = 1) {
  const row = await db.prepare(`SELECT * FROM articles
    WHERE editorial_status IN ('approved','rejected')
    ORDER BY id DESC LIMIT 1`).first();
  const stats = { checked: 0, approved: 0, rejected: 0, errors: 0 };
  if (!row) return stats;
  stats.checked = 1;
  try {
    const decision = await screenArticle(env, row);
    await saveEditorialDecision(db, row, decision);
    if (decision.approved) stats.approved++; else stats.rejected++;
  } catch (error) {
    stats.errors++;
    await markEditorialError(db, row, error?.message || error);
  }
  return stats;
}
function freshnessScore(article) {
  const date = new Date(article.published_at || article.collected_at).getTime();
  const age = (Date.now() - date) / 86400000;
  return Math.max(0, 100 - Math.max(0, age) * 10) + (Number(article.editorial_score) || 0);
}
async function getEditorialArticles(db, limit = EDITORIAL_LIMIT) {
  const r = await db.prepare(`SELECT a.*, s.name AS source_name FROM articles a
    LEFT JOIN sources s ON s.id=a.source_id
    WHERE a.editorial_status='approved'
      AND COALESCE(a.published_at,a.collected_at) >= ?
    ORDER BY a.collected_at DESC LIMIT 200`).bind(new Date(Date.now() - MAX_AGE_DAYS * 86400000).toISOString()).all();
  const sourceCounts = new Map(), topicCounts = new Map(), selected = [];
  const rows = (r.results || []).sort((a,b) => freshnessScore(b) - freshnessScore(a));
  for (const article of rows) {
    const sid = article.source_id;
    const topic = article.editorial_topic || article.category || "curiosities";
    if ((sourceCounts.get(sid) || 0) >= MAX_PER_SOURCE) continue;
    if ((topicCounts.get(topic) || 0) >= MAX_PER_TOPIC) continue;
    selected.push(article);
    sourceCounts.set(sid, (sourceCounts.get(sid) || 0) + 1);
    topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
    if (selected.length >= Math.min(limit, EDITORIAL_LIMIT)) break;
  }
  return selected;
}

// Полная административная выборка для аудита базы. Не применяется к публичной ленте.
async function getAllArticles(db, limit = 100, offset = 0) {
  const totalRow = await db.prepare("SELECT COUNT(*) AS n FROM articles").first();
  const total = Number(totalRow?.n || 0);
  const result = await db.prepare(`SELECT a.*, s.name AS source_name
    FROM articles a LEFT JOIN sources s ON s.id=a.source_id
    ORDER BY a.id DESC LIMIT ? OFFSET ?`).bind(limit, offset).all();
  return { total, articles: result.results || [] };
}
function normalizeArticleUrl(value) {
  try {
    const u = new URL(value);
    let host = u.hostname.toLowerCase().replace(/^www\./, "");
    // Известные зеркала одного источника считаем одним доменом.
    if (host === "afishadaily.ru" || host === "www.afishadaily.ru" || host === "daily.afisha.ru") host = "daily.afisha.ru";
    u.hash = "";
    const ignored = /^(utm_.+|fbclid|gclid|mc_cid|mc_eid|ref|source|from|yclid|_ga|_gl|output|amp)$/i;
    for (const key of [...u.searchParams.keys()]) if (ignored.test(key)) u.searchParams.delete(key);
    // Убираем типичные AMP-хвосты, не меняя основной путь статьи.
    u.pathname = u.pathname.replace(/\/(amp|amp\/?)$/i, "").replace(/\/+$/, "") || "/";
    u.searchParams.sort();
    const port = (u.port === "80" || u.port === "443") ? "" : (u.port ? `:${u.port}` : "");
    return `https://${host}${port}${u.pathname}${u.search}`;
  } catch { return safeString(value).trim().toLowerCase(); }
}
function normalizedTitle(value) {
  return safeString(value).toLowerCase().replace(/ё/g, "е")
    .replace(/https?:\/\/\S+/g, " ").replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ").trim();
}
function titleTokens(value) {
  const stop = new Set(["the","a","an","and","or","of","to","in","on","for","with","как","что","это","или","для","при","после","новый","новая","новое","ученые","учёные"]);
  return new Set(normalizedTitle(value).split(/\s+/).filter(x => x.length > 2 && !stop.has(x)));
}
function titleSimilarity(a, b) {
  const aa = titleTokens(a), bb = titleTokens(b);
  if (aa.size < 4 || bb.size < 4) return 0;
  let common = 0;
  for (const token of aa) if (bb.has(token)) common++;
  return common / (aa.size + bb.size - common);
}
function dateDistanceDays(a, b) {
  const da = new Date(a.published_at || a.collected_at || 0).getTime();
  const db = new Date(b.published_at || b.collected_at || 0).getTime();
  if (!da || !db || !Number.isFinite(da) || !Number.isFinite(db)) return Infinity;
  return Math.abs(da - db) / 86400000;
}
function likelySameArticle(a, b) {
  if (!a || !b) return false;
  if (a.url && b.url && normalizeArticleUrl(a.url) === normalizeArticleUrl(b.url)) return true;
  const ta = normalizedTitle(a.title || a.title_ru || "");
  const tb = normalizedTitle(b.title || b.title_ru || "");
  if (!ta || !tb || titleTokens(ta).size < 4 || titleTokens(tb).size < 4) return false;
  const days = dateDistanceDays(a, b);
  if (days > 3) return false;
  if (ta === tb) return true;
  const score = Math.max(titleSimilarity(ta, tb), titleSimilarity(a.title_ru, b.title_ru));
  // Между разными источниками порог намеренно выше, чтобы не склеивать общие сюжеты.
  const sameSource = Number(a.source_id) === Number(b.source_id);
  return score >= (sameSource ? 0.94 : 0.97);
}
async function getDuplicateReport(db) {
  const totalRow = await db.prepare("SELECT COUNT(*) AS n FROM articles").first();
  const total = Number(totalRow?.n || 0);
  const result = await db.prepare(`SELECT a.id, a.source_id, a.title, a.title_ru, a.url,
      a.published_at, a.collected_at, a.editorial_status, a.duplicate_of, s.name AS source_name
    FROM articles a LEFT JOIN sources s ON s.id=a.source_id
    ORDER BY a.id DESC LIMIT 5000`).all();
  const rows = result.results || [];
  const groups = new Map();
  const urlOwner = new Map();
  const dateBuckets = new Map();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const urlKey = normalizeArticleUrl(row.url);
    if (urlKey) {
      if (!urlOwner.has(urlKey)) urlOwner.set(urlKey, i);
      else {
        const owner = urlOwner.get(urlKey);
        const key = `url:${urlKey}`;
        if (!groups.has(key)) groups.set(key, new Set([owner]));
        groups.get(key).add(i);
      }
    }
    const day = safeString(row.published_at || row.collected_at).slice(0, 10);
    if (day && day.length === 10) {
      if (!dateBuckets.has(day)) dateBuckets.set(day, []);
      dateBuckets.get(day).push(i);
    }
  }
  for (const indices of dateBuckets.values()) {
    if (indices.length < 2 || indices.length > 250) continue;
    for (let x = 0; x < indices.length; x++) {
      for (let y = x + 1; y < indices.length; y++) {
        const i = indices[x], j = indices[y];
        if (likelySameArticle(rows[i], rows[j])) {
          const key = `title:${[i, j].sort((a,b)=>a-b).join(":")}`;
          groups.set(key, new Set([i, j]));
        }
      }
    }
  }
  // Объединяем пересекающиеся пары в полноценные группы.
  const parent = rows.map((_, i) => i);
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const join = (a,b) => { const ra=find(a), rb=find(b); if (ra!==rb) parent[rb]=ra; };
  for (const set of groups.values()) { const ids=[...set]; for (let k=1;k<ids.length;k++) join(ids[0],ids[k]); }
  // Повторная проверка заголовков внутри уже объединённых URL-групп.
  const byRoot = new Map();
  for (let i=0;i<rows.length;i++) { const root=find(i); if(!byRoot.has(root)) byRoot.set(root,[]); byRoot.get(root).push(rows[i]); }
  const duplicates=[];
  for (const articles of byRoot.values()) {
    if (articles.length < 2) continue;
    const duplicateReasons = new Set();
    for (let i=0;i<articles.length;i++) for(let j=i+1;j<articles.length;j++) {
      if (normalizeArticleUrl(articles[i].url) === normalizeArticleUrl(articles[j].url)) duplicateReasons.add("same_canonical_url");
      else if (likelySameArticle(articles[i],articles[j])) duplicateReasons.add("same_story_title_and_date");
    }
    duplicates.push({ reason:[...duplicateReasons], articles });
  }
  duplicates.sort((a,b)=>b.articles.length-a.articles.length);
  return { scanned: rows.length, total, truncated: total > rows.length,
    duplicate_groups: duplicates.length,
    duplicate_articles: duplicates.reduce((n,g)=>n+g.articles.length,0), groups: duplicates };
}
async function reconcileDuplicates(db) {
  const report = await getDuplicateReport(db);
  let marked = 0;
  for (const group of report.groups) {
    const articles = [...group.articles];
    // Сохраняем наиболее полезную запись: одобренную, с переводом и кратким содержанием.
    articles.sort((a,b) => {
      const rank = x => (x.editorial_status === "approved" ? 4 : 0) +
        (x.title_ru && !isPlaceholder(x.title_ru) ? 2 : 0) +
        (x.summary_ru && !isPlaceholder(x.summary_ru) ? 1 : 0);
      return rank(b)-rank(a) || Number(a.id)-Number(b.id);
    });
    const keeper = articles[0];
    for (const duplicate of articles.slice(1)) {
      if (Number(duplicate.id) === Number(keeper.id)) continue;
      if (duplicate.editorial_status === "duplicate" && Number(duplicate.duplicate_of) === Number(keeper.id)) continue;
      await db.prepare(`UPDATE articles SET editorial_status='duplicate', duplicate_of=?,
        editorial_reason=? WHERE id=?`)
        .bind(keeper.id, `Дубликат записи #${keeper.id}`, duplicate.id).run();
      marked++;
    }
    await db.prepare("UPDATE articles SET duplicate_of=NULL WHERE id=?").bind(keeper.id).run();
  }
  return { status:"completed", scanned:report.scanned, duplicate_groups:report.duplicate_groups, marked };
}
async function translatePending(db, env, limit = 1) {
  const stats = { checked: 0, translated: 0, errors: 0 };
  const rows = await db.prepare(`SELECT * FROM articles WHERE editorial_status='approved'
    AND (title_ru IS NULL OR TRIM(title_ru)='' OR LOWER(TRIM(title_ru)) IN ('заголовок','title','название')
      OR summary_ru IS NULL OR TRIM(summary_ru)='' OR LOWER(TRIM(summary_ru)) IN ('текст','summary','перевод'))
    ORDER BY collected_at DESC LIMIT 1`).all();
  for (const article of rows.results || []) {
    stats.checked++;
    try {
      const decision = await screenArticle(env, article);
      if (!decision.title_ru || !decision.summary_ru || isPlaceholder(decision.title_ru) || isPlaceholder(decision.summary_ru)) {
        throw new Error("Translation is incomplete");
      }
      await db.prepare("UPDATE articles SET title_ru=?,summary_ru=? WHERE id=?")
        .bind(decision.title_ru, decision.summary_ru, article.id).run();
      stats.translated++;
    } catch (e) { stats.errors++; }
  }
  return stats;
}

async function runCycle(env) {
  const db = env.DB;

  // Микроцикл: один источник, максимум два новых материала,
  // две редакционные проверки и один перевод. Ограничено для Workers Free.
  const collection = await collectNext(db, 2, 1);
  const editorial = await processEditorialQueue(db, env, SCREEN_PER_RUN);
  const translation = await translatePending(db, env, 1);
  return { status: "completed", message: "Микроцикл EFIR завершён",
    collection, editorial, translation, version: VERSION };
}
async function addTenNews(env) {
  const db = env.DB;
  const collection = await collectNext(db, 2, 1);
  const editorial = await processEditorialQueue(db, env, SCREEN_PER_RUN);
  return { status: "completed", message: "Безопасная порционная загрузка: один источник за запуск",
    collection, editorial, version: VERSION };
}

async function canonicalizeBatch(db, requestedLimit = 20) {
  const limit = Math.max(1, Math.min(20, Number(requestedLimit) || 20));
  const rows = await db.prepare(`SELECT id,url FROM articles
    WHERE canonical_url IS NULL OR canonical_url=''
    ORDER BY id LIMIT ?`).bind(limit).all();
  let updated = 0;
  for (const row of rows.results || []) {
    const canonical = normalizeArticleUrl(row.url);
    await db.prepare("UPDATE articles SET canonical_url=? WHERE id=?")
      .bind(canonical, row.id).run();
    updated++;
  }
  const remaining = await db.prepare(`SELECT COUNT(*) AS n FROM articles
    WHERE canonical_url IS NULL OR canonical_url=''`).first();
  return { status: "ok", updated, remaining: Number(remaining?.n || 0), next_step: "Повторяйте /canonicalize, пока remaining не станет 0" };
}

async function getStatus(db, env) {
  const count = async sql => (await db.prepare(sql).first())?.n || 0;
  const sources = await getActiveSources(db);
  return {
    status: "online", version: VERSION, database: "connected",
    ai: env.AI ? "connected" : "disconnected", sources: sources.length,
    articles: await count("SELECT COUNT(*) AS n FROM articles"),
    awaiting_editorial: await count("SELECT COUNT(*) AS n FROM articles WHERE editorial_status='pending'"),
    approved: await count("SELECT COUNT(*) AS n FROM articles WHERE editorial_status='approved'"),
    rejected: await count("SELECT COUNT(*) AS n FROM articles WHERE editorial_status='rejected'"),
    editorial_errors: await count("SELECT COUNT(*) AS n FROM articles WHERE editorial_status='error'"),
    duplicates: await count("SELECT COUNT(*) AS n FROM articles WHERE editorial_status='duplicate'"),
    timezone: "Europe/Moscow (UTC+3)", admin_authorization: "disabled",
    authorization: "disabled"
  };
}
async function getSources(db) {
  const r = await db.prepare("SELECT id,name,url,type,category,active,last_checked FROM sources ORDER BY id").all();
  return { status: "ok", count: (r.results || []).length, sources: r.results || [] };
}
async function getTranslationStatus(db) {
  const r = await db.prepare(`SELECT
    SUM(CASE WHEN editorial_status='approved' AND title_ru IS NOT NULL AND summary_ru IS NOT NULL THEN 1 ELSE 0 END) AS translated,
    SUM(CASE WHEN editorial_status='approved' AND (title_ru IS NULL OR summary_ru IS NULL) THEN 1 ELSE 0 END) AS pending
    FROM articles`).first();
  return { status: "ok", translated: r?.translated || 0, pending: r?.pending || 0 };
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (!env.DB) return json({ status: "error", error: "D1 binding DB is missing" }, 500);
      await ensureReady(env.DB);

      if (path === "/health") return json(await getStatus(env.DB, env));
      if (path === "/translation-status") return json(await getTranslationStatus(env.DB));
      if (path === "/sources") return json(await getSources(env.DB));
      if (path === "/") return json({
        name: "EFIR ENGINE", version: VERSION, status: "online",
        endpoints: ["/health", "/translation-status", "/", "/sources", "/articles",
          "/articles?all=1", "/duplicates", "/deduplicate", "/collect", "/screen", "/translate",
          "/canonicalize", "/retranslate", "/rescreen", "/run", "/add10"],
        admin_authorization: "disabled"
      });
      if (path === "/articles") {
        const limit = Math.min(getLimit(request.url, 100), 500);
        if (url.searchParams.get("all") === "1") {
          const rawOffset = Number(url.searchParams.get("offset") || 0);
          const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(Math.min(rawOffset, 1000000)) : 0;
          const result = await getAllArticles(env.DB, limit, offset);
          return json({ status: "ok", mode: "all", count: result.articles.length,
            total: result.total, limit, offset, has_more: offset + result.articles.length < result.total,
            articles: result.articles });
        }
        const articles = await getEditorialArticles(env.DB, limit);
        return json({ status: "ok", mode: "editorial", count: articles.length, articles });
      }
      if (path === "/duplicates") return json({ status: "ok", ...(await getDuplicateReport(env.DB)) });
      if (path === "/deduplicate") return json(await reconcileDuplicates(env.DB));
      if (path === "/collect") return json({ status: "completed", collection: await collectNext(env.DB, 2, 1) });
      if (path === "/screen") return json(await processEditorialQueue(env.DB, env, SCREEN_PER_RUN));
      if (path === "/translate") return json(await translatePending(env.DB, env, 1));
      if (path === "/canonicalize") return json(await canonicalizeBatch(env.DB, url.searchParams.get("limit") || 20));
      if (path === "/retranslate") return json(await translatePending(env.DB, env, 1));
      if (path === "/rescreen") return json(await rescreenArticles(env.DB, env, 1));
      if (path === "/run") return json(await runCycle(env));
      if (path === "/add10") return json(await addTenNews(env));
      return json({ status: "error", error: "Not found" }, 404);
    } catch (e) {
      return json({ status: "error", error: safeString(e.message || e), version: VERSION }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await ensureReady(env.DB);
      return runCycle(env);
    })());
  }
};