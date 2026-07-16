// Link Catcher — share a URL, get a classified row in Notion "All Projects".
// Pure keyword rules, no AI. Env vars: NOTION_TOKEN (required), CATCHER_KEY (required).

// Target the data source directly (new API): survives multi-data-source databases.
const DS_ID = "764fe63f-64fd-82a4-b918-073f3346eb3e";
const NOTION_VERSION = "2025-09-03";

// The dashboard's select options were renamed with emojis — write those exact
// names so we reuse existing options instead of creating plain duplicates.
const CAT_NAMES: Record<string, string> = {
  "AI": "🤖 AI", "Web Dev": "🌐 Web Dev",
  "Client Work": "💼 Client Work", "Ideas & Apps": "💡 Ideas & Apps",
};
const PRI_NAMES: Record<string, string> = {
  "Immediately": "☢️  Immediately", "High": "🔴 High", "Medium": "🟡 Medium", "Low": "⚪ Low",
};

const TOOL_DOMAINS: Record<string, string> = {
  "github.com": "code", "gitlab.com": "code", "bitbucket.org": "code",
  "huggingface.co": "ai", "replicate.com": "ai", "openai.com": "ai",
  "arxiv.org": "ai", "kaggle.com": "ai", "colab.research.google.com": "ai",
  "npmjs.com": "code", "pypi.org": "code",
};
const HOSTING_SUFFIXES = [".netlify.app", ".vercel.app", ".github.io", ".hf.space",
  ".pages.dev", ".surge.sh", ".onrender.com"];
const SOCIAL_DOMAINS = ["instagram.com", "facebook.com", "tiktok.com"];

const BUSINESS_KEYWORDS: Record<string, number> = {
  "impressum": 3, "datenschutz": 1, "öffnungszeiten": 2, "opening hours": 2,
  "termin": 2, "appointment": 2, "booking": 1, "reservierung": 2,
  "zahnarzt": 3, "dental": 2, "dentist": 3, "praxis": 2, "klinik": 2,
  "physiotherapie": 3, "arzt": 2, "clinic": 2,
  "restaurant": 3, "speisekarte": 3, "menu": 1, "pizzeria": 3, "imbiss": 3,
  "lieferservice": 2, "catering": 2, "café": 2, "bäckerei": 3,
  "friseur": 3, "salon": 2, "kosmetik": 3, "beauty": 2, "nagelstudio": 3,
  "yoga": 2, "tanzschule": 3, "fitnessstudio": 3, "fitness": 1, "studio": 1,
  "anwalt": 3, "kanzlei": 3, "rechtsanwalt": 3, "lawyer": 3, "steuerberater": 3,
  "hotel": 2, "pension": 2, "ferienwohnung": 3,
  "verein": 2, "schützenverein": 3, "club": 1,
  "handwerk": 2, "elektriker": 3, "sanitär": 3, "dachdecker": 3, "maler": 2,
  "autohaus": 3, "werkstatt": 2, "fahrschule": 3,
  "unsere leistungen": 2, "our services": 2, "kontaktieren sie uns": 2,
};
const AI_KEYWORDS: Record<string, number> = {
  "artificial intelligence": 3, " ai ": 2, "ai-": 1, "künstliche intelligenz": 3,
  "machine learning": 3, "deep learning": 3, "neural": 2, "llm": 3,
  "gpt": 2, "chatbot": 2, "rag": 2, "transformer": 2, "agent": 1,
  "language model": 3, "stable diffusion": 3, "computer vision": 3,
};
const WEB_KEYWORDS: Record<string, number> = {
  "website": 1, "frontend": 2, "css": 2, "react": 2, "template": 1,
  "landing page": 2, "web app": 2, "html": 1, "javascript": 2, "tailwind": 2,
};

function score(hay: string, table: Record<string, number>): number {
  let s = 0;
  for (const [kw, w] of Object.entries(table)) if (hay.includes(kw)) s += w;
  return s;
}

function meta(html: string, key: string): string {
  const re1 = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]+content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${key}["']`, "i");
  return (html.match(re1) || html.match(re2) || [, ""])[1].trim();
}

function cleanTitle(t: string): string {
  for (const sep of ["|", "–", "—", "::", " - "]) {
    if (t.includes(sep)) {
      const first = t.split(sep)[0].trim();
      if (first.length >= 3) return first.slice(0, 80);
    }
  }
  return t.trim().slice(0, 80);
}

export function analyze(rawUrl: string, html: string) {
  const parsed = new URL(rawUrl.includes("://") ? rawUrl : "https://" + rawUrl);
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const url = parsed.href;
  const today = new Date().toISOString().slice(0, 10);

  if (SOCIAL_DOMAINS.includes(domain)) {
    const segs = parsed.pathname.split("/").filter(s => s && !["p", "reel", "reels", "stories"].includes(s));
    const handle = (segs[0] || domain).replace(/[._]/g, " ");
    return {
      Project: handle.replace(/\b\w/g, c => c.toUpperCase()),
      Type: "Lead", Category: "Web Dev", Priority: "Medium", Status: "Idea",
      URL: url, GitHub: "",
      Notes: `${domain.split(".")[0]} profile — check bio for their website`,
      "Next Action": "Find their website / DM for pitch",
      _domain: domain, _reason: "social profile -> lead",
      // Duplicate identity = the specific profile, NOT the whole platform —
      // otherwise every Instagram link matches the first saved Instagram row.
      _needle: segs[0] ? `${domain}/${segs[0].toLowerCase()}` : domain,
    };
  }

  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ""])[1].trim();
  const desc = meta(html, "description") || meta(html, "og:description");
  const siteName = meta(html, "og:site_name");
  const ogTitle = meta(html, "og:title");
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .slice(0, 12000);
  const hay = [title, desc, ogTitle, text].join(" ").toLowerCase();

  // For repo/space URLs the path segment is the real name ("markitdown"),
  // not the platform's own og:site_name ("GitHub").
  const segs = parsed.pathname.split("/").filter(Boolean);
  let name: string;
  if (domain in TOOL_DOMAINS && segs.length) {
    name = segs[segs.length - 1].replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  } else {
    name = siteName || cleanTitle(ogTitle) || cleanTitle(title)
      || domain.split(".")[0].replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  }

  const biz = score(hay, BUSINESS_KEYWORDS), ai = score(hay, AI_KEYWORDS), web = score(hay, WEB_KEYWORDS);
  const githubUrl = ["github.com", "gitlab.com"].includes(domain) ? url : "";
  let typ: string, category: string, reason: string;

  if (domain in TOOL_DOMAINS) {
    typ = "Project";
    category = (TOOL_DOMAINS[domain] === "ai" || ai > 0) ? "AI" : (web > ai ? "Web Dev" : "Ideas & Apps");
    reason = `${domain} is a code/tool platform`;
  } else if (HOSTING_SUFFIXES.some(s => domain.endsWith(s))) {
    typ = "Project"; category = ai >= 3 ? "AI" : "Web Dev"; reason = "deployed-app domain";
  } else if (biz >= 3) {
    typ = "Lead"; category = "Web Dev"; reason = `business keywords (score ${biz})`;
  } else if (ai >= 3) {
    typ = "Project"; category = "AI"; reason = `AI keywords (score ${ai})`;
  } else {
    typ = domain.endsWith(".de") && html ? "Lead" : "Project";
    category = typ === "Lead" ? "Web Dev" : "Ideas & Apps";
    reason = "weak signals — defaulted";
  }

  let notes = desc.replace(/\s+/g, " ").trim().slice(0, 180) || `Auto-captured from ${domain} on ${today}`;
  if (!html) notes += " (page not fetched — URL rules only)";

  // On platforms hosting many distinct things (repos, spaces, channels), the
  // duplicate identity is domain + path; for a normal business site it's the domain.
  const sharedPlatform = domain in TOOL_DOMAINS
    || ["youtube.com", "youtu.be", "x.com", "twitter.com", "linkedin.com"].includes(domain);
  const needle = sharedPlatform && segs.length
    ? `${domain}/${segs.slice(0, 2).join("/").toLowerCase()}`
    : domain;

  return {
    Project: name, Type: typ, Category: category, Priority: "Medium", Status: "Idea",
    URL: githubUrl ? "" : url, GitHub: githubUrl, Notes: notes,
    "Next Action": typ === "Lead" ? "Prepare redesign pitch"
      : (githubUrl ? "Clone repo & try it out" : "Review & decide first step"),
    _domain: domain, _reason: reason, _needle: needle,
  };
}

async function notion(path: string, payload: unknown, token: string, method = "POST") {
  const r = await fetch("https://api.notion.com/v1/" + path, {
    method,
    headers: {
      "Authorization": "Bearer " + token,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`Notion ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

const sel = (v: string) => ({ select: { name: v } });
const txt = (v: string) => ({ rich_text: v ? [{ text: { content: v.slice(0, 1900) } }] : [] });

function formPage(key: string, msg = "") {
  return new Response(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Link Catcher</title><body style="font-family:-apple-system,sans-serif;background:#191919;color:#eee;padding:24px;max-width:520px;margin:auto">
<h2>🚀 Link → Project Dashboard</h2>
<form method=post action=/add>
<input type=hidden name=key value="${key}"><input type=hidden name=ui value=1>
<input name=url placeholder="Paste a link…" autofocus required style="width:100%;padding:14px;font-size:16px;border-radius:10px;border:1px solid #444;background:#252525;color:#eee;box-sizing:border-box">
<button style="margin-top:12px;width:100%;padding:14px;border-radius:10px;border:0;background:#2f6feb;color:#fff;font-size:16px">Add to dashboard</button>
</form><p style="color:#9a9">${msg}</p></body>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// One-click bookmarklet mode (pop=1): a self-closing confirmation popup, like /park.
function esc(s: string) { return (s || "").replace(/[<>&"]/g, c => (({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" } as Record<string, string>)[c])); }
function popup(ok: boolean, head: string, line: string, autoMs = 1600) {
  const bg = ok ? "#0f172a" : "#7f1d1d";
  const auto = ok ? `<scr` + `ipt>setTimeout(function(){try{window.close()}catch(e){}},${autoMs})</scr` + `ipt>` : "";
  return new Response(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Link Catcher</title><body style="margin:0;font-family:-apple-system,sans-serif;background:${bg};color:#eee;display:flex;flex-direction:column;justify-content:center;align-items:center;height:100vh;text-align:center;padding:16px">
<div style="font-size:20px;margin-bottom:8px">${head}</div>
<div style="font-size:14px;opacity:.9;max-width:360px">${esc(line)}</div>
<div style="font-size:12px;opacity:.5;margin-top:10px">${ok ? "closes itself — or close this tab" : "close this and try again"}</div>
${auto}</body>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export default async (req: Request) => {
  const u = new URL(req.url);
  const params: Record<string, string> = Object.fromEntries(u.searchParams);
  if (req.method === "POST") {
    const ct = req.headers.get("content-type") || "";
    try {
      if (ct.includes("json")) Object.assign(params, await req.json());
      else if (ct.includes("form")) for (const [k, v] of await req.formData()) params[k] = String(v);
    } catch { /* ignore malformed body */ }
  }

  const KEY = Netlify.env.get("CATCHER_KEY") || "";
  if (!KEY || params.key !== KEY) return new Response("Unauthorized — missing or wrong key", { status: 401 });
  if (!params.url) return formPage(params.key);

  const TOKEN = Netlify.env.get("NOTION_TOKEN") || "";
  const wantsUi = params.ui === "1";
  const wantsPop = params.pop === "1";
  const reply = (ok: boolean, message: string) =>
    wantsPop ? popup(ok, ok ? "✅ Added to Project Dashboard" : "❌ Couldn’t add", message, 1600)
    : wantsUi ? formPage(params.key, (ok ? "✅ " : "❌ ") + message)
    : Response.json({ ok, message }, { status: ok ? 200 : 500 });

  if (!TOKEN) return reply(false, "NOTION_TOKEN env var is not set in Netlify (Site settings → Environment variables).");

  // 1. fetch the page (best effort, 6.5s budget)
  let html = "";
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 6500);
    const r = await fetch(params.url.includes("://") ? params.url : "https://" + params.url, {
      signal: ac.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh) LinkCatcher/1.0", "Accept-Language": "de,en;q=0.8" },
    });
    html = (await r.text()).slice(0, 400000);
    clearTimeout(timer);
  } catch { /* classify from URL alone */ }

  // 2. rules
  let row;
  try {
    row = analyze(params.url, html);
  } catch (e) {
    return reply(false, "That doesn't look like a valid link.");
  }

  try {
    // 3. duplicate check — match the specific profile/repo, and also look in
    // the GitHub column (repo links are stored there, not in URL)
    const dup = await notion(`data_sources/${DS_ID}/query`, {
      filter: { or: [
        { property: "URL", url: { contains: row._needle } },
        { property: "GitHub", url: { contains: row._needle } },
      ] }, page_size: 1,
    }, TOKEN);
    if (dup.results?.length && params.force !== "1") {
      const t = dup.results[0].properties?.Project?.title?.map((x: any) => x.plain_text).join("") || "an existing row";
      return reply(true, `Already in the dashboard as “${t}” — skipped.`);
    }

    // 4. create row (prepend the user's typed comment to Notes, if any)
    const userNote = (params.note || "").trim();
    const props: Record<string, unknown> = {
      Project: { title: [{ text: { content: row.Project.slice(0, 200) } }] },
      Category: sel(CAT_NAMES[row.Category] ?? row.Category),
      Priority: sel(PRI_NAMES[row.Priority] ?? row.Priority),
      Status: sel(row.Status), Type: sel(row.Type),
      Notes: txt(userNote ? userNote + (row.Notes ? " · " + row.Notes : "") : row.Notes),
      "Next Action": txt(row["Next Action"]),
    };
    if (row.URL) props.URL = { url: row.URL };
    if (row.GitHub) props.GitHub = { url: row.GitHub };
    await notion("pages", { parent: { type: "data_source_id", data_source_id: DS_ID }, properties: props }, TOKEN);

    return reply(true, `${row.Project} added — ${row.Type} / ${row.Category} (${row._reason})`);
  } catch (e: any) {
    return reply(false, String(e.message || e).slice(0, 300));
  }
};

export const config = { path: "/add" };
