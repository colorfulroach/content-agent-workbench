const form = document.querySelector("#agent-form");
const statusEl = document.querySelector("#run-status span:last-child");
const statusDot = document.querySelector(".status-dot");
const emptyState = document.querySelector("#empty-state");
const resultBoard = document.querySelector("#result-board");
const toast = document.querySelector("#toast");
const copyExportButton = document.querySelector("#copy-export");

let currentResult = null;

const fieldNames = [
  "brandName",
  "positioning",
  "audience",
  "product",
  "goal",
  "painPoints",
  "history",
  "sourceFacts",
  "tone",
  "cadence",
  "provider"
];

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
  }, 1800);
}

function setStatus(text, state = "idle") {
  statusEl.textContent = text;
  statusDot.dataset.state = state;
}

function setPipelineState(activeStep) {
  const order = ["topic", "draft", "rewrite", "review", "schedule"];
  document.querySelectorAll(".pipeline-step").forEach((step) => {
    const stepName = step.dataset.step;
    const index = order.indexOf(stepName);
    const activeIndex = order.indexOf(activeStep);
    step.classList.remove("is-idle", "is-active", "is-done");
    if (activeStep === "done" || index < activeIndex) step.classList.add("is-done");
    else if (stepName === activeStep) step.classList.add("is-active");
    else step.classList.add("is-idle");
  });
}

function collectPayload() {
  const formData = new FormData(form);
  const payload = {};
  fieldNames.forEach((name) => {
    payload[name] = String(formData.get(name) || "").trim();
  });
  payload.platforms = formData.getAll("platforms");
  return payload;
}

function fillForm(data) {
  fieldNames.forEach((name) => {
    const field = form.elements[name];
    if (field && data[name] !== undefined) field.value = data[name];
  });

  const selected = new Set(data.platforms || []);
  form.querySelectorAll('input[name="platforms"]').forEach((box) => {
    box.checked = selected.has(box.value);
  });
}

function persistForm() {
  localStorage.setItem("contentAgentBrief", JSON.stringify(collectPayload()));
}

function loadPersistedForm() {
  const raw = localStorage.getItem("contentAgentBrief");
  if (!raw) return false;
  try {
    fillForm(JSON.parse(raw));
    return true;
  } catch {
    return false;
  }
}

async function loadTemplate() {
  const response = await fetch("/api/template");
  const data = await response.json();
  fillForm(data);
  persistForm();
  showToast("已载入示例");
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function paragraph(text) {
  return escapeHtml(text).replace(/\n/g, "<br />");
}

function renderTopics(topics) {
  document.querySelector("#topics").innerHTML = topics
    .map(
      (item) => `
        <div class="topic-item">
          <div>
            <strong>${escapeHtml(item.title)}</strong>
            <span>${escapeHtml(item.angle)} · ${escapeHtml(item.reason)}</span>
          </div>
          <b>${item.score}</b>
        </div>
      `
    )
    .join("");
}

function renderDraft(draft) {
  document.querySelector("#draft-title").textContent = draft.title;
  document.querySelector("#draft").innerHTML = `
    <p class="lead">${paragraph(draft.opening)}</p>
    ${draft.sections
      .map(
        (section) => `
          <section class="draft-section">
            <h4>${escapeHtml(section.heading)}</h4>
            <p>${paragraph(section.body)}</p>
          </section>
        `
      )
      .join("")}
    <p class="cta-line">${paragraph(draft.cta)}</p>
  `;
}

function renderRewrites(rewrites) {
  document.querySelector("#rewrites").innerHTML = rewrites
    .map(
      (item) => `
        <section class="rewrite-item">
          <div class="rewrite-title">
            <span>${escapeHtml(item.name)}</span>
            <strong>${escapeHtml(item.title)}</strong>
          </div>
          <p>${paragraph(item.body)}</p>
          <small>${escapeHtml(item.extras)}</small>
        </section>
      `
    )
    .join("");
}

function renderTitles(titles) {
  document.querySelector("#titles").innerHTML = titles
    .map(
      (item) => `
        <div class="title-item">
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.fit)} · ${escapeHtml(item.note)}</span>
        </div>
      `
    )
    .join("");
}

function renderReview(review) {
  document.querySelector("#review-status").textContent = review.status;
  document.querySelector("#review").innerHTML = `
    <div class="review-score">
      <strong>${review.score}</strong>
      <span>综合评分</span>
    </div>
    <div class="check-list">
      ${review.checks
        .map(
          (item) => `
            <div>
              <b>${escapeHtml(item.name)}</b>
              <span>${escapeHtml(item.result)}</span>
              <p>${escapeHtml(item.detail)}</p>
            </div>
          `
        )
        .join("")}
    </div>
    <ul class="edit-list">
      ${review.nextEdits.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
    </ul>
  `;
}

function renderSchedule(schedule) {
  document.querySelector("#schedule").innerHTML = schedule
    .map(
      (item) => `
        <div class="schedule-item">
          <time>${escapeHtml(item.date)} ${escapeHtml(item.time)}</time>
          <strong>${escapeHtml(item.platform)}</strong>
          <span>${escapeHtml(item.task)}</span>
        </div>
      `
    )
    .join("");
}

function renderResult(result) {
  currentResult = result;
  emptyState.classList.add("is-hidden");
  resultBoard.classList.remove("is-hidden");

  document.querySelector("#result-mode").textContent =
    result.mode === "openai" ? "模型增强结果" : "本地 Agent 结果";
  document.querySelector("#result-title").textContent = result.selectedTopic.title;
  document.querySelector("#metric-topics").textContent = result.topics.length;
  document.querySelector("#metric-platforms").textContent = result.rewrites.length;
  document.querySelector("#metric-review").textContent = result.review.score;

  renderTopics(result.topics);
  renderDraft(result.draft);
  renderRewrites(result.rewrites);
  renderTitles(result.titles);
  renderReview(result.review);
  renderSchedule(result.schedule);

  if (result.providerWarning) showToast(result.providerWarning);
}

async function runAgent(event) {
  event.preventDefault();
  const payload = collectPayload();
  if (!payload.platforms.length) {
    showToast("请至少选择一个目标平台");
    return;
  }

  persistForm();
  setStatus("运行中", "active");
  setPipelineState("topic");
  document.querySelector("#run-agent").disabled = true;

  const stages = ["draft", "rewrite", "review", "schedule"];
  let stageIndex = 0;
  const stageTimer = window.setInterval(() => {
    setPipelineState(stages[stageIndex] || "schedule");
    stageIndex += 1;
  }, 320);

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error(`接口返回 ${response.status}`);
    const result = await response.json();
    renderResult(result);
    setPipelineState("done");
    setStatus("已完成", "done");
    showToast("Agent 链路已完成");
  } catch (error) {
    setStatus("运行失败", "error");
    showToast(error.message || "生成失败");
  } finally {
    window.clearInterval(stageTimer);
    document.querySelector("#run-agent").disabled = false;
  }
}

document.querySelector("#load-template").addEventListener("click", loadTemplate);
form.addEventListener("submit", runAgent);
form.addEventListener("input", persistForm);

copyExportButton.addEventListener("click", async () => {
  if (!currentResult) return;
  await navigator.clipboard.writeText(currentResult.exportText);
  showToast("完整结果已复制");
});

if (!loadPersistedForm()) {
  loadTemplate();
}
