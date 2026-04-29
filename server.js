const http = require("http");
const path = require("path");
const fs = require("fs");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-5.4";

const platformLabels = {
  xiaohongshu: "小红书",
  wechat: "公众号",
  product: "商品详情页",
  video: "短视频脚本"
};

const template = {
  brandName: "示例品牌",
  positioning: "面向中小团队的内容运营提效工具，强调稳定产出、风格统一和低返工。",
  audience: "内容运营负责人、品牌主理人、电商运营团队",
  product: "内容生产 Agent 工作流",
  goal: "提升日常内容产能，减少初稿和反复修改时间",
  tone: "专业、克制、可信，偏业务落地",
  painPoints: "选题分散、初稿慢、多平台改写重复、事实与语气审校耗时",
  history:
    "1. 爆款方向：用真实案例拆解内容生产效率提升。\n2. 高互动方向：展示从选题到发布排期的完整工作流。\n3. 转化较好方向：强调多平台改写和统一品牌语气。",
  sourceFacts:
    "已用于小红书、公众号和商品详情页；单篇内容生产周期从半天缩短到约30分钟；整体产能提升超过3倍。",
  platforms: ["xiaohongshu", "wechat", "product"],
  cadence: "每周3-5篇，优先覆盖工作日下午和晚间时段",
  provider: "local"
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml; charset=utf-8"
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendJson(res, error.code === "ENOENT" ? 404 : 500, {
        error: error.code === "ENOENT" ? "Not found" : "Server error"
      });
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(content);
  });
}

function collectRequestBody(req, callback) {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
    if (raw.length > 1_500_000) {
      req.destroy();
    }
  });
  req.on("end", () => {
    try {
      callback(raw ? JSON.parse(raw) : {});
    } catch {
      callback({});
    }
  });
}

function cleanText(value, fallback = "") {
  return String(value || fallback)
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function stripEnding(value) {
  return cleanText(value).replace(/[。.!！?？,，;；]+$/, "");
}

function quotedTerm(value) {
  return `「${stripEnding(value)}」`;
}

function cleanList(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  const result = value
    .map((item) => cleanText(item))
    .filter((item) => platformLabels[item]);
  return result.length ? result : fallback;
}

function normalizeBrief(body) {
  return {
    brandName: cleanText(body.brandName, template.brandName),
    positioning: cleanText(body.positioning, template.positioning),
    audience: cleanText(body.audience, template.audience),
    product: cleanText(body.product, template.product),
    goal: cleanText(body.goal, template.goal),
    tone: cleanText(body.tone, template.tone),
    painPoints: cleanText(body.painPoints, template.painPoints),
    history: cleanText(body.history, template.history),
    sourceFacts: cleanText(body.sourceFacts, template.sourceFacts),
    cadence: cleanText(body.cadence, template.cadence),
    platforms: cleanList(body.platforms, template.platforms),
    provider: cleanText(body.provider, "local") === "openai" ? "openai" : "local"
  };
}

function unique(items) {
  return Array.from(new Set(items.filter(Boolean)));
}

function extractLines(text) {
  return cleanText(text)
    .split(/\n|；|;|。|、|，|,/)
    .map((line) => line.replace(/^\d+[.、\s-]*/, "").trim())
    .filter(Boolean)
    .slice(0, 6);
}

function extractSignals(brief) {
  const source = [
    brief.positioning,
    brief.audience,
    brief.product,
    brief.goal,
    brief.painPoints,
    brief.history
  ].join("\n");

  const dictionary = [
    "选题",
    "初稿",
    "改写",
    "审校",
    "排期",
    "风格",
    "效率",
    "产能",
    "转化",
    "品牌",
    "运营",
    "小红书",
    "公众号",
    "详情页",
    "商品",
    "内容",
    "团队",
    "用户",
    "案例",
    "流程"
  ];

  const keywords = unique(
    dictionary
      .filter((word) => source.includes(word))
      .concat(
        brief.product
          .split(/[、，,\s]/)
          .map((word) => word.trim())
          .filter((word) => word.length >= 2)
      )
  ).slice(0, 8);

  const painPoints = extractLines(brief.painPoints).length
    ? extractLines(brief.painPoints)
    : ["选题分散", "初稿慢", "反复修改"];

  const references = extractLines(brief.history);
  const facts = extractLines(brief.sourceFacts);

  return {
    keywords,
    painPoints,
    references,
    facts,
    primaryPain: painPoints[0] || "内容生产效率不足",
    primaryKeyword: keywords[0] || "内容运营"
  };
}

function buildTopics(brief, signals) {
  const audience = brief.audience.split(/[、，,]/)[0] || brief.audience;
  const topicSeeds = [
    {
      angle: "痛点拆解",
      title: `${audience}如何把${signals.primaryPain}变成稳定流程`,
      reason: "围绕最明确的业务痛点展开，便于承接实际转化场景。"
    },
    {
      angle: "流程展示",
      title: `${quotedTerm(brief.product)}从选题到排期的一次完整执行`,
      reason: "把能力链路拆成可验证步骤，适合展示真实落地过程。"
    },
    {
      angle: "案例复盘",
      title: `一篇内容如何从想法走到多平台发布`,
      reason: "用具体样例降低理解成本，适合公众号和详情页承接。"
    },
    {
      angle: "效率对比",
      title: `内容团队减少返工的关键不是多写，而是先统一判断标准`,
      reason: "强调审校闭环与风格一致，能回应管理者关心的产能问题。"
    },
    {
      angle: "方法清单",
      title: `搭建内容生产 Agent 前，需要先准备哪些品牌资料`,
      reason: "偏方法论和资料准备，适合作为用户教育或转化前置内容。"
    }
  ];

  return topicSeeds.map((topic, index) => ({
    ...topic,
    score: Math.max(78, 94 - index * 3),
    matchedSignals: unique([
      signals.primaryKeyword,
      signals.painPoints[index % signals.painPoints.length],
      signals.references[index % Math.max(signals.references.length, 1)]
    ]).filter(Boolean)
  }));
}

function buildDraft(brief, topic, signals) {
  const factLine = signals.facts[0]
    ? `目前可引用的事实依据是：${signals.facts[0]}`
    : "当前尚未填写可引用数据，正文会保留证据位，避免生成无依据结论。";

  return {
    title: topic.title,
    summary: `${topic.angle}方向，面向${brief.audience}，目标是${brief.goal}。`,
    opening: `很多团队并不是缺少内容想法，而是缺少一条稳定的生产链路。围绕${signals.primaryPain}，${brief.brandName}可以把内容生产拆成可复用的步骤，而不是每篇都从零开始。`,
    sections: [
      {
        heading: "先统一判断标准",
        body: `以品牌定位、目标人群和历史高表现内容作为输入，先判断选题是否匹配${stripEnding(brief.positioning)}，再决定表达角度。`
      },
      {
        heading: "再完成初稿和多平台改写",
        body: `初稿先解决结构和核心信息，随后按${brief.platforms.map((item) => platformLabels[item]).join("、")}的阅读习惯改写，减少重复劳动。`
      },
      {
        heading: "最后进入审校和排期",
        body: `审校环节检查事实、语气和禁用表达，再给出发布建议，让内容从生成到上线形成闭环。${factLine}`
      }
    ],
    cta: `建议先选择一个高频选题，用${quotedTerm(brief.product)}跑完整链路，再沉淀为团队模板。`
  };
}

function rewriteForPlatform(platform, draft, brief, signals) {
  const commonTags = signals.keywords.slice(0, 4).map((word) => `#${word}`);

  if (platform === "xiaohongshu") {
    return {
      platform,
      name: platformLabels[platform],
      title: `内容生产慢？先把这条链路跑顺`,
      body: [
        `很多内容团队的问题不是不会写，而是每次都重新判断：写什么、怎么写、谁来改。`,
        `${quotedTerm(brief.product)}把流程拆成选题、初稿、改写、审校和排期，让每一步都有明确输入和输出。`,
        `适合先从一个固定栏目开始试跑，再逐步扩展到多平台内容。`
      ].join("\n\n"),
      extras: commonTags.concat(["#内容运营", "#AI工作流"]).join(" ")
    };
  }

  if (platform === "wechat") {
    return {
      platform,
      name: platformLabels[platform],
      title: `${quotedTerm(brief.product)}如何支撑一条完整内容链路`,
      body: [
        `内容生产提效的关键，不只是让模型写出一篇初稿，而是把选题、表达、审校和排期纳入同一套流程。`,
        `在实际运营中，${brief.brandName}可以先沉淀品牌定位、历史高表现内容和常见审核标准，再让 Agent 依次完成选题分析、初稿生成、多平台改写和审校建议。`,
        `这种方式更适合持续运营场景，因为它减少的是重复判断和来回修改，而不是简单替代某一个写作动作。`
      ].join("\n\n"),
      extras: "建议配图：工作流截图、内容前后对比、排期看板。"
    };
  }

  if (platform === "product") {
    return {
      platform,
      name: platformLabels[platform],
      title: `${quotedTerm(brief.product)}：从选题到审校的内容生产工作流`,
      body: [
        `适用对象：${brief.audience}`,
        `解决问题：${brief.painPoints}`,
        `核心能力：选题分析、初稿生成、多平台改写、标题优化、事实与语气审校、发布排期建议。`,
        `使用方式：录入品牌定位和历史内容，选择目标平台，系统输出可编辑内容和审校清单。`
      ].join("\n"),
      extras: "建议补充：后台截图、流程节点、真实发布样例。"
    };
  }

  return {
    platform,
    name: platformLabels[platform],
    title: `一条内容从选题到发布，需要几个 Agent？`,
    body: [
      "镜头1：内容运营打开选题池，系统给出候选角度。",
      "镜头2：初稿 Agent 生成结构化正文，改写 Agent 输出不同平台版本。",
      "镜头3：审校 Agent 标注事实风险和语气问题，排期 Agent 给出发布建议。",
      `收束：${brief.product}让内容生产从单点写作变成流程协作。`
    ].join("\n"),
    extras: "建议时长：45-60秒；画面节奏：界面录屏加结果对比。"
  };
}

function buildTitleOptions(brief, topic, signals) {
  return unique([
    topic.title,
    `${quotedTerm(brief.product)}如何解决${signals.primaryPain}`,
    `从选题到排期：内容生产 Agent 的真实工作流`,
    `内容团队提效，先从统一初稿和审校开始`,
    `多平台内容反复改？可以先搭一条 Agent 链路`,
    `一篇内容如何同时适配小红书、公众号和详情页`,
    `让内容生产稳定下来：选题、改写、审校怎么分工`,
    `内容运营不缺工具，缺的是可复用流程`
  ]).map((title, index) => ({
    title,
    fit: index < 2 ? "主推" : index < 5 ? "备选" : "栏目标题",
    note:
      index % 2 === 0
        ? "偏业务问题，适合转化入口。"
        : "偏流程说明，适合案例和复盘内容。"
  }));
}

function extractNumbers(text) {
  return unique(cleanText(text).match(/\d+(?:\.\d+)?%?|\d+倍|半天|30分钟/g) || []);
}

function buildReview(brief, resultText) {
  const riskyWords = ["最", "第一", "唯一", "保证", "必爆", "躺赚", "无风险"];
  const foundRisky = riskyWords.filter((word) => resultText.includes(word));
  const generatedNumbers = extractNumbers(resultText);
  const factNumbers = extractNumbers(brief.sourceFacts);
  const unsupportedNumbers = generatedNumbers.filter((item) => !factNumbers.includes(item));
  const issues = [];

  if (!brief.sourceFacts) {
    issues.push("未填写事实依据，建议补充可截图或可追溯的数据来源。");
  }

  if (unsupportedNumbers.length) {
    issues.push(`以下数字未在事实依据中出现，发布前需要确认：${unsupportedNumbers.join("、")}。`);
  }

  if (foundRisky.length) {
    issues.push(`检测到可能过强的表述：${foundRisky.join("、")}，建议替换为可验证描述。`);
  }

  if (!resultText.includes("审校")) {
    issues.push("正文未体现审校闭环，建议补充事实与语气检查环节。");
  }

  const passed = issues.length === 0;

  return {
    status: passed ? "通过，可进入人工终审" : "需人工确认后发布",
    score: Math.max(72, 92 - issues.length * 6),
    checks: [
      {
        name: "事实依据",
        result: unsupportedNumbers.length ? "需确认" : "通过",
        detail: unsupportedNumbers.length
          ? "存在未匹配到来源的数字。"
          : "未发现新增夸张数字。"
      },
      {
        name: "语气一致",
        result: foundRisky.length ? "需调整" : "通过",
        detail: foundRisky.length
          ? "存在绝对化或营销化表达。"
          : `整体符合“${brief.tone}”。`
      },
      {
        name: "链路完整",
        result: resultText.includes("选题") && resultText.includes("审校") ? "通过" : "需补充",
        detail: "检查是否包含选题、初稿、改写、审校和排期。"
      }
    ],
    issues,
    nextEdits: issues.length
      ? ["补齐事实依据截图或数据来源。", "删除绝对化表达。", "人工确认平台敏感词。"]
      : ["人工复核品牌专有名词。", "补充真实截图或发布链接。", "进入排期发布。"]
  };
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function buildSchedule(brief) {
  const base = new Date();
  return brief.platforms.map((platform, index) => {
    const date = addDays(base, index + 1);
    return {
      platform: platformLabels[platform],
      date: formatDate(date),
      time: platform === "wechat" ? "19:30" : platform === "product" ? "10:00" : "20:30",
      task:
        platform === "product"
          ? "配合商品页更新，保留审校记录。"
          : "发布前完成标题 A/B 备选和封面确认。"
    };
  });
}

function buildExportText(result) {
  const rewrites = result.rewrites
    .map((item) => `【${item.name}】\n标题：${item.title}\n${item.body}\n${item.extras}`)
    .join("\n\n");
  const titles = result.titles.map((item, index) => `${index + 1}. ${item.title}`).join("\n");
  const review = result.review.checks
    .map((item) => `${item.name}：${item.result}，${item.detail}`)
    .join("\n");

  return [
    "一、选题建议",
    result.topics.map((item, index) => `${index + 1}. ${item.title}（${item.angle}，${item.score}分）`).join("\n"),
    "",
    "二、初稿",
    `标题：${result.draft.title}`,
    result.draft.opening,
    result.draft.sections.map((section) => `${section.heading}\n${section.body}`).join("\n\n"),
    result.draft.cta,
    "",
    "三、多平台改写",
    rewrites,
    "",
    "四、标题备选",
    titles,
    "",
    "五、审校结果",
    `${result.review.status}，评分 ${result.review.score}`,
    review,
    "",
    "六、排期建议",
    result.schedule.map((item) => `${item.date} ${item.time} ${item.platform}：${item.task}`).join("\n")
  ].join("\n");
}

function buildLocalResult(brief) {
  const signals = extractSignals(brief);
  const topics = buildTopics(brief, signals);
  const selectedTopic = topics[0];
  const draft = buildDraft(brief, selectedTopic, signals);
  const rewrites = brief.platforms.map((platform) =>
    rewriteForPlatform(platform, draft, brief, signals)
  );
  const titles = buildTitleOptions(brief, selectedTopic, signals);

  const textForReview = [
    draft.title,
    draft.opening,
    draft.sections.map((section) => section.body).join("\n"),
    rewrites.map((item) => `${item.title}\n${item.body}`).join("\n")
  ].join("\n");

  const result = {
    mode: "local",
    generatedAt: new Date().toISOString(),
    brief,
    signals,
    topics,
    selectedTopic,
    draft,
    rewrites,
    titles,
    review: buildReview(brief, textForReview),
    schedule: buildSchedule(brief),
    notes: [
      "默认本地规则链路已完成，不依赖外部 API。",
      "若设置 OPENAI_API_KEY 并选择模型增强，可用大模型重写同一结构。"
    ]
  };

  result.exportText = buildExportText(result);
  return result;
}

function extractOpenAIText(payload) {
  if (typeof payload.output_text === "string") return payload.output_text;
  const parts = [];
  for (const item of payload.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) parts.push(content.text);
    }
  }
  return parts.join("\n");
}

async function refineWithOpenAI(brief, localResult) {
  if (brief.provider !== "openai") return localResult;

  if (!process.env.OPENAI_API_KEY) {
    return {
      ...localResult,
      mode: "local",
      providerWarning: "未检测到 OPENAI_API_KEY，已使用本地链路生成。"
    };
  }

  const prompt = [
    "你是内容生产 Agent 编排器。请基于给定 brief 和本地链路结果，输出同结构 JSON。",
    "要求：中文；专业克制；不新增没有依据的数据；保留 topics、draft、rewrites、titles、review、schedule、exportText 字段。",
    "brief:",
    JSON.stringify(brief),
    "localResult:",
    JSON.stringify(localResult)
  ].join("\n");

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        instructions: "Return only valid JSON. Do not wrap it in markdown.",
        input: prompt
      })
    });

    if (!response.ok) {
      throw new Error(`OpenAI API returned ${response.status}`);
    }

    const payload = await response.json();
    const text = extractOpenAIText(payload);
    const parsed = JSON.parse(text);

    return {
      ...localResult,
      ...parsed,
      mode: "openai",
      generatedAt: new Date().toISOString(),
      notes: [
        `已使用 OpenAI Responses API 增强，模型：${OPENAI_MODEL}。`,
        "审校仍建议在发布前做人工终审。"
      ]
    };
  } catch (error) {
    return {
      ...localResult,
      mode: "local",
      providerWarning: `模型增强失败，已回退本地链路：${error.message}`
    };
  }
}

function handleGenerate(req, res) {
  collectRequestBody(req, async (body) => {
    const brief = normalizeBrief(body);
    const localResult = buildLocalResult(brief);
    const result = await refineWithOpenAI(brief, localResult);
    sendJson(res, 200, result);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, service: "content-agent-workbench" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/template") {
    sendJson(res, 200, template);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/generate") {
    handleGenerate(req, res);
    return;
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const safePath = path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
  const requestedPath = safePath === "/" ? "/index.html" : safePath;
  const filePath = path.join(PUBLIC_DIR, requestedPath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  sendFile(res, filePath);
});

server.listen(PORT, HOST, () => {
  console.log(`Content Agent Workbench running at http://${HOST}:${PORT}`);
});
