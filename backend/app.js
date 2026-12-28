const API = "";
let token = localStorage.getItem("babymomo_token") || "";
let currentUser = null;
let currentPage = 1;
let currentCaseId = null;
let dupPage = 1;
const PAGE_SIZE = 30;
const VIEWS = ["dashboard", "cases", "records", "exercises", "progress", "duplicates", "alerts", "import", "report", "users", "settings", "audit", "issues", "api", "feedback"];
let exPage = 1;

async function api(path, options = {}) {
  const headers = options.headers || {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(API + path, { ...options, headers });
  if (res.status === 401) {
    doLogout();
    throw new Error("登入已過期");
  }
  if (options.raw) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || (typeof data.detail === "string" ? data.detail : res.statusText) || "請求失敗");
  return data;
}

async function downloadBlob(path, fallbackName) {
  const res = await api(path, { raw: true });
  if (!res.ok) {
    let msg = "下載失敗";
    try {
      const j = await res.json();
      msg = j.detail || msg;
    } catch (_) {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  let fname = fallbackName;
  const cd = res.headers.get("Content-Disposition") || "";
  const m = cd.match(/filename="?([^";]+)"?/i);
  if (m) fname = m[1];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function stageClass(stage) {
  if (!stage) return "bg-secondary";
  const s = String(stage);
  if (s.indexOf("嚴重") >= 0) return "bg-danger";
  if (s === "肌少症") return "bg-warning text-dark";
  if (s.indexOf("前期") >= 0) return "bg-info text-dark";
  if (s === "正常") return "bg-success";
  return "bg-secondary";
}

/** 伺服器時間多為 UTC，顯示成台灣時間（UTC+8） */
function fmtTaiwanTime(iso) {
  if (!iso) return "";
  try {
    const s = String(iso).trim();
    // 已是本機字串 yyyy-mm-dd hh:mm:ss
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) && s.indexOf("T") < 0) {
      return s.slice(0, 19);
    }
    const d = new Date(s.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(s) ? s : s + "Z");
    if (isNaN(d.getTime())) return s.replace("T", " ").slice(0, 19);
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || "00";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
  } catch (_) {
    return String(iso).replace("T", " ").slice(0, 19);
  }
}


/** 目前台灣時間字串（寫入客製建議用） */
function nowTaiwanTime() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const get = (x) => (parts.find((p) => p.type === x) || {}).value || "00";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
  } catch (_) {
    const d = new Date();
    d.setMinutes(d.getMinutes() + d.getTimezoneOffset() + 480);
    return d.toISOString().slice(0, 19).replace("T", " ");
  }
}

function stageBadge(stage) {
  const map = {
    "正常": "badge-normal",
    "肌少症前期": "badge-pre",
    "肌少症": "badge-sarco",
    "嚴重肌少症": "badge-severe",
  };
  const cls = map[stage] || stageClass(stage);
  return '<span class="badge ' + cls + '">' + (stage || "-") + "</span>";
}

// 避免舊快取或缺函式
window.stageClass = stageClass;
window.stageBadge = stageBadge;

function isAdmin() {
  return currentUser && ["superadmin", "admin", "company_admin"].includes(currentUser.role);
}

async function doLogin() {
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const errBox = document.getElementById("loginError");
  errBox.classList.add("d-none");
  try {
    const form = new URLSearchParams();
    form.append("username", username);
    form.append("password", password);
    const res = await fetch(API + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "登入失敗");
    token = data.access_token;
    currentUser = data.user;
    localStorage.setItem("babymomo_token", token);
    localStorage.setItem("babymomo_user", JSON.stringify(currentUser));
    enterApp();
  } catch (e) {
    errBox.textContent = e.message;
    errBox.classList.remove("d-none");
  }
}

function doLogout() {
  token = "";
  currentUser = null;
  localStorage.removeItem("babymomo_token");
  localStorage.removeItem("babymomo_user");
  document.getElementById("authOverlay").style.display = "flex";
  document.getElementById("app").style.display = "none";
}

function enterApp() {
  document.getElementById("authOverlay").style.display = "none";
  document.getElementById("app").style.display = "block";
  document.getElementById("navUser").textContent =
    `${currentUser.display_name}（${currentUser.role}）`;
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.style.display = isAdmin() ? "" : "none";
  });
  setRange(90);
  loadStats();
  loadAlertCount();
  renderShortcuts();
  if (isAdmin()) {
    loadIssueCount();
  }
  showView("dashboard");
  if (!window._alertTimer) {
    window._alertTimer = setInterval(() => {
      loadAlertCount();
      if (isAdmin()) loadIssueCount();
    }, 60000);
  }
}

function showView(name) {
  VIEWS.forEach((v) => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.style.display = v === name ? "block" : "none";
  });
  document.querySelectorAll(".sidebar .nav-link[data-view]").forEach((a) => {
    a.classList.toggle("active", a.getAttribute("data-view") === name);
  });
  if (name === "dashboard") {
    loadStats();
    renderShortcuts();
  }
  // 手機：切換頁面後自動收合側欄
  if (typeof toggleSidebar === "function") toggleSidebar(false);
  if (name === "records") loadRecords();
  if (name === "alerts") loadAlerts();
  if (name === "cases") loadCases();
  if (name === "progress") loadProgressList();
  if (name === "users") loadUsers();
  if (name === "settings") {
    loadThresholds();
    loadEquipment();
    loadReminderSettings();
  }
  if (name === "audit") loadAudit();
  if (name === "issues") loadIssues();
  if (name === "report") {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 30);
    document.getElementById("repStart").value = start.toISOString().slice(0, 10);
    document.getElementById("repEnd").value = end.toISOString().slice(0, 10);
  }
}

function setRange(days) {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - days);
  document.getElementById("statStart").value = start.toISOString().slice(0, 10);
  document.getElementById("statEnd").value = end.toISOString().slice(0, 10);
  loadStats();
}

function setRangePreset(kind) {
  const end = new Date();
  const start = new Date();
  if (kind === "week") {
    const day = end.getDay() || 7;
    start.setDate(end.getDate() - day + 1);
  } else if (kind === "month") {
    start.setDate(1);
  } else if (kind === "year") {
    start.setMonth(0, 1);
  } else if (kind === "all") {
    document.getElementById("statStart").value = "";
    document.getElementById("statEnd").value = "";
    loadStats();
    return;
  }
  document.getElementById("statStart").value = start.toISOString().slice(0, 10);
  document.getElementById("statEnd").value = end.toISOString().slice(0, 10);
  loadStats();
}

async function loadStats() {
  const start = document.getElementById("statStart").value;
  const end = document.getElementById("statEnd").value;
  let url = "/api/stats?";
  if (start) url += `start_date=${start}&`;
  if (end) url += `end_date=${end}&`;
  try {
    const s = await api(url);
    document.getElementById("sTotal").textContent = s.total_records;
    document.getElementById("sUsers").textContent = s.unique_users;
    document.getElementById("sGrip").textContent = s.avg_grip + " kg";
    document.getElementById("sMulti").textContent = s.multi_abnormal_rate + "%";
    document.getElementById("summaryText").textContent = s.summary_text;

    // --- 肌少症分期：圓餅圖 ---
    const pieEl = document.getElementById("pieChart");
    const pie = echarts.getInstanceByDom(pieEl) || echarts.init(pieEl);
    const order = ["嚴重肌少症", "肌少症", "肌少症前期", "正常"];
    const colorMap = {
      "正常": "#cbd5e1",
      "肌少症前期": "#f5c542",
      "肌少症": "#f08a4b",
      "嚴重肌少症": "#e06b8a",
    };
    const rawPie = s.sarcopenia_pie || [];
    const pieData = order.map((n) => {
      const hit = rawPie.find((d) => d.name === n);
      return {
        name: n,
        value: hit ? hit.value : 0,
        itemStyle: { color: colorMap[n] }
      };
    }).filter((d) => d.value > 0);

    pie.setOption({
      tooltip: {
        trigger: "item",
        formatter: "{b}：{c} 人（{d}%）"
      },
      legend: {
        bottom: 0,
        icon: "rect",
        itemWidth: 12,
        itemHeight: 8,
        textStyle: { color: "#64748b", fontSize: 12 },
      },
      series: [{
        type: "pie",
        radius: ["0%", "68%"],
        center: ["50%", "46%"],
        data: pieData,
        label: {
          show: true,
          formatter: "{b}\n{c} 人",
          color: "#334155",
          fontSize: 12,
        },
        labelLine: { length: 12, length2: 8 },
        emphasis: { scale: true, scaleSize: 6 },
      }],
    }, true);

    // --- 月度趨勢：檢測次數 + 平均握力雙長條 ---
    const trendEl = document.getElementById("trendChart");
    const trend = echarts.getInstanceByDom(trendEl) || echarts.init(trendEl);
    const m = s.monthly_trends || { months: [], counts: [], avg_grip: [], avg_chair: [], avg_walk: [] };
    const months = m.months || [];
    trend.setOption({
      color: ["#2bb8a8", "#8ea4f5"],
      tooltip: { trigger: "axis" },
      legend: {
        data: ["檢測次數", "平均握力"],
        top: 0,
        textStyle: { color: "#64748b", fontSize: 12 },
      },
      grid: { left: 44, right: 44, top: 40, bottom: 36 },
      xAxis: {
        type: "category",
        data: months,
        axisLine: { lineStyle: { color: "#e2e8f0" } },
        axisLabel: { color: "#94a3b8", fontSize: 11 },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: "次數",
          nameTextStyle: { color: "#94a3b8", fontSize: 11 },
          splitLine: { lineStyle: { color: "#f1f5f9" } },
          axisLabel: { color: "#94a3b8" },
        },
        {
          type: "value",
          name: "kg",
          nameTextStyle: { color: "#94a3b8", fontSize: 11 },
          splitLine: { show: false },
          axisLabel: { color: "#94a3b8" },
        },
      ],
      series: [
        {
          name: "檢測次數",
          type: "bar",
          barMaxWidth: 26,
          data: m.counts || [],
          itemStyle: { color: "#2bb8a8", borderRadius: [4, 4, 0, 0] },
        },
        {
          name: "平均握力",
          type: "bar",
          yAxisIndex: 1,
          barMaxWidth: 26,
          data: m.avg_grip || [],
          itemStyle: { color: "#8ea4f5", borderRadius: [4, 4, 0, 0] },
        },
      ],
    }, true);

    window.addEventListener("resize", () => {
      pie.resize();
      trend.resize();
    });
  } catch (e) {
    document.getElementById("summaryText").textContent = "載入失敗：" + e.message;
  }
  loadReminders();
}

let _reminderSettings = { window_days: 14, lead_days: [7, 1] };

async function loadReminderSettings() {
  try {
    const data = await api("/api/settings/reminders");
    _reminderSettings = {
      window_days: Number(data.window_days) || 14,
      lead_days: Array.isArray(data.lead_days) ? data.lead_days.map(Number) : [7, 1],
    };
  } catch (e) {
    _reminderSettings = { window_days: 14, lead_days: [7, 1] };
  }
  const w = document.getElementById("remWindowDays");
  const l = document.getElementById("remLeadDays");
  if (w) w.value = _reminderSettings.window_days;
  if (l) l.value = (_reminderSettings.lead_days || []).join(",");
  const hint = document.getElementById("reminderSettingHint");
  if (hint) {
    const leads = (_reminderSettings.lead_days || []).join("、");
    hint.textContent = `顯示範圍：未來 ${_reminderSettings.window_days} 天內；提前提醒：到期前 ${leads || "—"} 天（可於「門檻設定」由機構調整）。`;
  }
  return _reminderSettings;
}

async function saveReminderSettings() {
  const msg = document.getElementById("reminderSettingsMsg");
  const windowDays = parseInt(document.getElementById("remWindowDays")?.value || "14", 10);
  const leadRaw = (document.getElementById("remLeadDays")?.value || "7,1").split(",");
  const body = {
    window_days: windowDays,
    lead_days: leadRaw.map((x) => parseInt(String(x).trim(), 10)).filter((n) => !isNaN(n)),
  };
  try {
    const data = await api("/api/settings/reminders", { method: "PUT", body: JSON.stringify(body) });
    _reminderSettings = data;
    if (msg) {
      msg.className = "small mt-2 text-success";
      msg.textContent = "提醒設定已儲存，儀表板將依此顯示。";
    }
    await loadReminders();
  } catch (e) {
    if (msg) {
      msg.className = "small mt-2 text-danger";
      msg.textContent = e.message || "儲存失敗";
    }
  }
}

async function loadReminders() {
  const card = document.getElementById("reminderCard");
  const list = document.getElementById("reminderList");
  if (!card || !list) return;
  try {
    if (!_reminderSettings || !_reminderSettings.window_days) {
      await loadReminderSettings();
    } else {
      // 保持與伺服器同步（首次進儀表板時）
      try { await loadReminderSettings(); } catch (e) {}
    }
    const win = _reminderSettings.window_days || 14;
    const leadDays = (_reminderSettings.lead_days || [7, 1]).map(Number);
    const maxLead = leadDays.length ? Math.max(...leadDays) : 7;
    const data = await api(`/api/reminders?days=${encodeURIComponent(win)}`);
    if (!data.items || !data.items.length) {
      card.style.display = "none";
      return;
    }
    card.style.display = "block";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let soonCount = 0;
    const rows = data.items.slice(0, 40).map((r) => {
      const due = r.next_follow_date || "";
      let daysLeft = null;
      if (due) {
        const d = new Date(due + "T00:00:00");
        daysLeft = Math.round((d - today) / 86400000);
      }
      const overdue = !!r.overdue || (daysLeft != null && daysLeft < 0);
      const inLeadWindow = daysLeft != null && daysLeft >= 0 && daysLeft <= maxLead;
      if (!overdue && inLeadWindow) soonCount += 1;
      let badgeCls = "bg-info text-dark";
      let badgeText = due || "-";
      if (overdue) {
        badgeCls = "bg-danger";
        badgeText = `${due} 逾期`;
      } else if (inLeadWindow) {
        badgeCls = "bg-warning text-dark";
        if (daysLeft === 0) badgeText = `${due} 今天到期`;
        else if (daysLeft === 1) badgeText = `${due} 明天到期`;
        else badgeText = `${due} ${daysLeft} 天後`;
      }
      return `
      <div class="d-flex justify-content-between align-items-center border-bottom py-1 px-1 small">
        <div>
          <a href="#" onclick="goCaseDetail('${r.id_card}'); return false;" class="fw-semibold text-decoration-none">${r.user_name || r.id_card}</a>
          ${typeof stageBadge === "function" ? stageBadge(r.stage) : ""}
          <span class="text-muted ms-1">${r.content ? r.content.slice(0, 40) : ""}</span>
        </div>
        <div class="text-nowrap">
          <span class="badge ${badgeCls}">${badgeText}</span>
        </div>
      </div>`;
    });
    document.getElementById("reminderOverdue").textContent = `${data.overdue_count || 0} 筆逾期`;
    const soonEl = document.getElementById("reminderSoon");
    if (soonEl) soonEl.textContent = soonCount ? `${soonCount} 筆即將到期` : "";
    list.innerHTML = rows.join("");
  } catch (e) {
    card.style.display = "none";
  }
}


async function loadProgressList() {
  const box = document.getElementById("progressList");
  const detail = document.getElementById("progressDetail");
  if (!box) return;
  if (detail) { detail.style.display = "none"; detail.innerHTML = ""; }
  const q = document.getElementById("progressQ")?.value?.trim() || "";
  const only = document.getElementById("progressOnlyComp")?.checked;
  let url = "/api/progress?page_size=100";
  if (q) url += `&q=${encodeURIComponent(q)}`;
  if (only) url += "&only_comparable=true";
  else url += "&only_comparable=false";
  box.innerHTML = '<div class="text-muted">載入中...</div>';
  try {
    const data = await api(url);
    if (!data.items || !data.items.length) {
      box.innerHTML = '<div class="alert alert-info">目前沒有可顯示的個案。請先完成至少 2 次檢測（前測＋後測）。</div>';
      return;
    }
    box.innerHTML = `
      <div class="table-responsive">
        <table class="table table-hover align-middle">
          <thead class="table-light">
            <tr>
              <th>姓名</th><th>身分證</th><th>檢測筆數</th>
              <th>前測日</th><th>後測日</th><th>分期變化</th>
              <th>進步/退步</th><th>期間運動</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${data.items.map((it) => {
              const p = it.progress || {};
              const pre = p.pre || {};
              const post = p.post || {};
              const st = p.stage || {};
              const ex = p.exercise || {};
              let stBadge = "-";
              if (st.status === "進步") stBadge = '<span class="badge bg-success">進步</span>';
              else if (st.status === "退步") stBadge = '<span class="badge bg-danger">退步</span>';
              else if (st.status === "持平") stBadge = '<span class="badge bg-warning text-dark">持平</span>';
              else if (!p.available) stBadge = '<span class="text-muted small">資料不足</span>';
              const imp = (p.metrics || []).filter(m => m.improved === true).length;
              const dec = (p.metrics || []).filter(m => m.improved === false).length;
              const masked = (it.id_card || "").length >= 6 ? it.id_card.slice(0,6)+"****" : (it.id_card || "");
              return `<tr>
                <td class="fw-semibold">${it.user_name || "-"}</td>
                <td class="small text-muted">${masked}</td>
                <td>${it.record_count || 0}</td>
                <td class="small">${pre.measure_date || "-"}</td>
                <td class="small">${post.measure_date || "-"}</td>
                <td>${stBadge}<div class="small text-muted">${st.before || ""} → ${st.after || ""}</div></td>
                <td class="small"><span class="text-success">↑${imp}</span> / <span class="text-danger">↓${dec}</span></td>
                <td class="small">${ex.sessions || 0} 次 · ${ex.total_duration_min || 0} 分</td>
                <td>
                  <button class="btn btn-sm btn-outline-primary" onclick="showProgressDetail('${it.id_card}')">詳情</button>
                  <button class="btn btn-sm btn-outline-secondary" onclick="showView('records'); setTimeout(()=>openCase('${it.id_card}'),200)">個案</button>
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
      <div class="small text-muted">共 ${data.total || 0} 人</div>`;
  } catch (e) {
    box.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
  }
}

async function showProgressDetail(idCard) {
  const detail = document.getElementById("progressDetail");
  if (!detail) return;
  detail.style.display = "block";
  detail.innerHTML = '<div class="text-muted">載入詳情...</div>';
  try {
    const data = await api(`/api/cases/${encodeURIComponent(idCard)}`);
    const prog = data.progress;
    const p = data.profile || {};
    if (!prog || !prog.available) {
      detail.innerHTML = `<div class="alert alert-warning">${prog?.reason || "無法比較"}</div>`;
      return;
    }
    const gender = (p.gender || (prog.pre && prog.pre.gender) || "").toUpperCase();
    const isMale = gender === "M" || gender === "男";
    const isFemale = gender === "F" || gender === "女";
    // 寶貝機系統內建標準值
    const standardMap = {
      "握力 kg": isMale ? "≥ 28" : (isFemale ? "≥ 18" : "男≥28 / 女≥18"),
      "五次坐站 秒": "< 12",
      "走路時間 秒": "< 20",
      "SMI": isMale ? "≥ 7.0" : (isFemale ? "≥ 5.7" : "男≥7.0 / 女≥5.7"),
      "體脂率 %": isMale ? "10～20%" : (isFemale ? "23～36.9%" : "男10-20 / 女23-36.9"),
      "BMI": "18.5～23.9",
    };
    const rows = (prog.metrics || []).map((m) => {
      let badge = '<span class="badge bg-secondary">—</span>';
      if (m.status === "進步") badge = '<span class="badge bg-success">進步</span>';
      else if (m.status === "退步") badge = '<span class="badge bg-danger">退步</span>';
      else if (m.status === "持平") badge = '<span class="badge bg-warning text-dark">持平</span>';
      const d = m.delta == null ? "-" : (m.delta > 0 ? "+" + m.delta : String(m.delta));
      const std = standardMap[m.label] || "-";
      return `<tr>
        <td>${m.label}</td>
        <td class="small text-muted">${std}</td>
        <td>${m.before != null ? m.before : "-"}</td>
        <td class="fw-semibold">${m.after != null ? m.after : "-"}</td>
        <td>${d}</td>
        <td>${badge}</td>
      </tr>`;
    }).join("");
    const st = prog.stage || {};
    const ex = prog.exercise || {};
    const exRows = (ex.items || []).slice(-12).reverse().map((it) =>
      `<tr>
        <td class="small">${it.date || "-"}</td>
        <td class="small">${it.machine_name || it.type || "-"}</td>
        <td class="small">${it.duration_sec != null ? (Math.round(it.duration_sec/60*10)/10)+" 分" : "-"}</td>
        <td class="small">${it.calories != null ? it.calories : "-"}</td>
      </tr>`
    ).join("");
    detail.innerHTML = `
      <div class="card border-primary shadow-sm">
        <div class="card-header bg-primary text-white py-2 d-flex justify-content-between">
          <span><i class="bi bi-person-badge me-1"></i>${p.user_name || ""} · 前後測詳情</span>
          <button class="btn btn-sm btn-light" onclick="document.getElementById('progressDetail').style.display='none'">關閉</button>
        </div>
        <div class="card-body">
          <p class="small">${prog.summary_text || ""}</p>
          <div class="table-responsive">
            <table class="table table-sm">
              <thead class="table-light"><tr><th>項目</th><th>標準值</th><th>前測</th><th>後測</th><th>變化</th><th>結果</th></tr></thead>
              <tbody>
                ${rows}
                <tr>
                  <td>肌少症分期</td>
                  <td class="small text-muted">—</td>
                  <td>${st.before || "-"}</td>
                  <td class="fw-semibold">${st.after || "-"}</td>
                  <td>—</td>
                  <td>${st.status || "-"}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="rounded p-3 mb-2" style="background:#f0f9ff">
            <div class="fw-semibold small">期間運動</div>
            <div class="small">共 <b>${ex.sessions||0}</b> 次 · <b>${ex.total_duration_min||0}</b> 分鐘 · <b>${ex.total_calories||0}</b> kcal</div>
          </div>
          ${exRows ? `<table class="table table-sm mb-0"><thead class="table-light"><tr><th>日期</th><th>器材</th><th>時間</th><th>kcal</th></tr></thead><tbody>${exRows}</tbody></table>` : '<div class="small text-muted">此期間無運動上傳紀錄</div>'}
        </div>
      </div>`;
    detail.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    detail.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
  }
}


async function loadCases() {
  const q = document.getElementById("caseQ").value.trim();
  const stage = document.getElementById("caseStage").value;
  const need = document.getElementById("caseNeedCare").checked;
  let url = `/api/cases?page=1&page_size=100`;
  if (q) url += `&q=${encodeURIComponent(q)}`;
  if (stage) url += `&stage=${encodeURIComponent(stage)}`;
  if (need) url += `&need_care=true`;
  const box = document.getElementById("casesGrid");
  box.innerHTML = '<div class="col-12 text-muted">載入中...</div>';
  try {
    const data = await api(url);
    document.getElementById("casesTotal").textContent = `共 ${data.total} 位個案`;
    const chips = document.getElementById("quickCaseChips");
    if (chips) {
      const top = data.items.slice(0, 8);
      chips.innerHTML = top.length
        ? top.map((c) => {
            const mask = (c.id_card || "").length >= 6 ? c.id_card.slice(0,6)+"****" : (c.id_card||"");
            return `<button class="chip-btn" onclick="goCaseDetail('${c.id_card}')">${mask}（${c.user_name || ""} ${c.age || ""}歲）</button>`;
          }).join("") + `<button class="chip-btn" onclick="showView('cases')">篩選「肌少症前期」</button>`
        : '<span class="text-muted small">匯入資料後會出現個案按鈕</span>';
    }
    if (!data.items.length) {
      box.innerHTML = '<div class="col-12"><div class="alert alert-light border">尚無個案資料，請先匯入檢測紀錄。</div></div>';
      return;
    }
    box.innerHTML = data.items.map((c) => `
      <div class="col-md-6 col-lg-4">
        <div class="case-card p-3 ${c.need_care ? "need-care" : ""}" style="position:relative;">
          <button class="btn btn-sm btn-outline-danger position-absolute" 
                  style="top:8px; right:8px; z-index:2; padding:2px 8px;" 
                  title="刪除此個案全部資料"
                  onclick="event.stopPropagation(); deleteCase('${c.id_card}', '${(c.user_name||'').replace(/\'/g,"\\'")}')">
            <i class="bi bi-trash"></i>
          </button>
          <div onclick="goCaseDetail('${c.id_card}')" style="cursor:pointer; padding-right:30px;">
          <div class="d-flex justify-content-between align-items-start">
            <div>
              <strong>${c.user_name}</strong>
              <div class="small text-muted">${c.id_card} · ${c.gender === "M" ? "男" : "女"} · ${c.age || "-"}歲</div>
            </div>
            ${stageBadge(c.latest_stage)}
          </div>
          <div class="small mt-2">
            最近：${c.latest_time || "-"}<br>
            握力 ${c.grip_strength ?? "-"} · 坐站 ${c.chair_stand_time ?? "-"} · SMI ${c.smi ?? "-"}
          </div>
          <div class="small mt-1">
            共 ${c.total_records} 筆 · 異常 ${c.abnormal_times} 次
            ${(c.open_alerts || c.need_care) ? `<i class="bi bi-bell-fill text-danger me-1" title="需關懷"></i>` : ""}
            ${c.open_alerts ? `<span class="badge bg-danger ms-1">未處理 ${c.open_alerts}</span>` : ""}
            ${c.need_care ? '<span class="badge bg-warning text-dark ms-1">需關懷</span>' : ""}
          </div>
          </div>
        </div>
      </div>
    `).join("");
  } catch (e) {
    box.innerHTML = `<div class="col-12"><div class="alert alert-danger">${e.message}</div></div>`;
  }
}

function goCaseDetail(idCard) {
  showView("records");
  openCase(idCard);
}

async function loadRecords() {
  const q = document.getElementById("searchQ").value.trim();
  const start = document.getElementById("recStart").value;
  const end = document.getElementById("recEnd").value;
  const stage = document.getElementById("recStage").value;
  const gender = document.getElementById("recGender").value;
  const abnormal = document.getElementById("recAbnormalOnly").checked;
  let url = `/api/measurements?page=${currentPage}&page_size=${PAGE_SIZE}`;
  if (q) url += `&q=${encodeURIComponent(q)}`;
  if (start) url += `&start_date=${start}`;
  if (end) url += `&end_date=${end}`;
  if (stage) url += `&stage=${encodeURIComponent(stage)}`;
  if (gender) url += `&gender=${gender}`;
  if (abnormal) url += `&abnormal_only=true`;
  try {
    const data = await api(url);
    const tbody = document.getElementById("recordsBody");
    if (!tbody) { console.warn("recordsBody not found"); return; }
    tbody.innerHTML = "";
    data.items.forEach((r) => {
      const tr = document.createElement("tr");
      tr.style.cursor = "pointer";
      tr.onclick = () => openCase(r.id_card);
      const careIcon = (r.open_alerts > 0 || r.need_care || (r.abnormal_count > 0))
        ? `<i class="bi bi-bell-fill text-danger me-1" title="需關懷／有異常"></i>`
        : "";
      tr.innerHTML = `
        <td class="text-primary">${r.id_card}</td>
        <td>${careIcon}${r.user_name || ""}</td>
        <td>${r.gender === "M" ? "男" : "女"} / ${r.age || "-"}</td>
        <td>${r.measure_time || r.measure_date || "-"}</td>
        <td>${r.height != null && r.height !== "" ? r.height : "<span class='text-danger'>空白</span>"}</td>
        <td>${r.weight != null && r.weight !== "" ? r.weight : "-"}</td>
        <td>${r.grip_strength != null ? r.grip_strength : "-"}</td>
        <td>${r.chair_stand_time != null ? r.chair_stand_time : "-"}</td>
        <td>${r.walking_time != null ? r.walking_time : "-"}</td>
        <td>${r.smi != null ? r.smi : "-"}</td>
        <td>${r.body_fat != null ? r.body_fat + "%" : "-"}</td>
        <td>${stageBadge(r.sarcopenia_stage)}</td>
        <td>${r.abnormal_count || 0}</td>
        <td>
          <button type="button" class="btn btn-sm btn-outline-primary py-0" onclick="event.stopPropagation();openEditMeasurement(${r.id})">編輯</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
    document.getElementById("recTotal").textContent = `共 ${data.total} 筆`;
    document.getElementById("pageInfo").textContent = `${data.page} / ${Math.max(1, Math.ceil(data.total / PAGE_SIZE))}`;
  } catch (e) {
    alert(e.message);
  }
}

function changePage(delta) {
  currentPage = Math.max(1, currentPage + delta);
  loadRecords();
}

async function loadDuplicates() {
  const qEl = document.getElementById("dupQ");
  const q = qEl ? qEl.value.trim() : "";
  let url = `/api/duplicates?page=${dupPage}&page_size=${PAGE_SIZE}`;
  if (q) url += `&q=${encodeURIComponent(q)}`;
  try {
    const data = await api(url);
    const tbody = document.getElementById("dupBody");
    if (!tbody) return;
    tbody.innerHTML = "";
    (data.items || []).forEach((r) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r.id_card}</td>
        <td>${r.user_name}</td>
        <td>${r.gender === "M" ? "男" : "女"} / ${r.age || "-"}</td>
        <td>${r.measure_time || r.measure_date || "-"}</td>
        <td>${r.grip_strength != null ? r.grip_strength : "-"}</td>
        <td>${r.chair_stand_time != null ? r.chair_stand_time : "-"}</td>
        <td>${r.walking_time != null ? r.walking_time : "-"}</td>
        <td>${r.smi != null ? r.smi : "-"}</td>
        <td>${stageBadge(r.sarcopenia_stage)}</td>
      `;
      tbody.appendChild(tr);
    });
    const totalEl = document.getElementById("dupTotal");
    if (totalEl) totalEl.textContent = `共 ${data.total} 筆（同一天較舊的資料）`;
    const badge = document.getElementById("dupBadge");
    if (badge) {
      badge.textContent = data.total || 0;
      badge.style.display = data.total ? "inline" : "none";
    }
  } catch (e) {
    alert(e.message);
  }
}

function changeDupPage(delta) {
  dupPage = Math.max(1, dupPage + delta);
  loadDuplicates();
}

const EX_TYPE_LABEL = {
  ResistanceExercise: "阻力運動",
  AerobicExercise: "有氧運動",
  GripTraining: "握力訓練",
};

async function loadExercises() {
  const q = (document.getElementById("exQ") || {}).value || "";
  const start = (document.getElementById("exStart") || {}).value || "";
  const end = (document.getElementById("exEnd") || {}).value || "";
  const typ = (document.getElementById("exType") || {}).value || "";
  let url = `/api/exercises?page=${exPage}&page_size=${PAGE_SIZE}`;
  if (q.trim()) url += `&q=${encodeURIComponent(q.trim())}`;
  if (start) url += `&start_date=${start}`;
  if (end) url += `&end_date=${end}`;
  if (typ) url += `&exercise_type=${encodeURIComponent(typ)}`;
  try {
    const data = await api(url);
    const tbody = document.getElementById("exBody");
    if (!tbody) return;
    tbody.innerHTML = "";
    (data.items || []).forEach((r) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="small">${r.measure_time || r.measure_date || "-"}</td>
        <td class="text-primary small">${r.id_card || "-"}</td>
        <td>${r.user_name || "-"}</td>
        <td><span class="badge bg-info text-dark">${EX_TYPE_LABEL[r.exercise_type] || r.exercise_type || "-"}</span></td>
        <td>${r.machine_name || r.machine_code || "-"}</td>
        <td>${r.duration_sec != null ? r.duration_sec : "-"}</td>
        <td>${r.reps != null ? r.reps : "-"}</td>
        <td>${r.calories != null ? r.calories : "-"}</td>
        <td>${r.distance_km != null ? r.distance_km : "-"}</td>
        <td>${r.achievement_rate != null ? r.achievement_rate : "-"}</td>
        <td class="small text-muted" style="max-width:220px">${r.summary || "-"}</td>
        <td><button class="btn btn-sm btn-outline-danger" onclick="event.stopPropagation();deleteExercise(${r.id})">刪除</button></td>
      `;
      tbody.appendChild(tr);
    });
    const info = document.getElementById("exPagerInfo");
    if (info) info.textContent = `共 ${data.total || 0} 筆 · 第 ${data.page || 1} 頁`;
  } catch (e) {
    const msg = document.getElementById("exMsg");
    if (msg) msg.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    else alert(e.message);
  }
}

function deleteCurrentCase() {
  if (!currentCaseId) return alert("尚未選擇個案");
  const nameEl = document.getElementById("caseName");
  let name = currentCaseId;
  if (nameEl) {
    name = nameEl.innerText.split("\n")[0].replace(/[A-Z0-9]{6}\*\*\*\*/g, "").trim() || currentCaseId;
  }
  deleteCase(currentCaseId, name);
}

async function deleteCase(idCard, userName) {
  const name = userName || idCard;
  const msg = `確定要刪除個案「${name}」（${idCard}）的全部資料嗎？\n\n此動作會永久刪除：\n• 所有檢測紀錄\n• 相關異常通報\n• 運動輔具紀錄\n• 客製建議\n\n刪除後無法復原！`;
  if (!confirm(msg)) return;
  try {
    const res = await api(`/api/cases/${encodeURIComponent(idCard)}`, { method: "DELETE" });
    alert(`已成功刪除個案 ${name}\n\n刪除檢測紀錄：${res.deleted_measurements || 0} 筆`);
    // 重新整理相關畫面
    if (typeof loadCases === "function") loadCases();
    closeCase();
    if (typeof loadRecords === "function") loadRecords();
    if (typeof loadDashboard === "function") loadDashboard();
  } catch (e) {
    alert("刪除失敗：" + (e.message || String(e)));
  }
}

async function deleteExercise(id) {
  if (!confirm("確定刪除此筆運動紀錄？")) return;
  try {
    await api(`/api/exercises/${id}`, { method: "DELETE" });
    loadExercises();
  } catch (e) {
    alert(e.message);
  }
}

async function migrateExerciseFromMeasurements() {
  if (!confirm("將檢測紀錄中「只有運動、沒有體適能數值」的資料移到運動輔具專區？")) return;
  const msg = document.getElementById("exMsg");
  try {
    if (msg) msg.innerHTML = '<div class="alert alert-info">處理中…</div>';
    const data = await api("/api/exercises/migrate-from-measurements", { method: "POST" });
    if (msg) msg.innerHTML = `<div class="alert alert-success">已移動 <strong>${data.moved || 0}</strong> 筆到運動輔具專區</div>`;
    loadExercises();
    if (typeof loadRecords === "function") loadRecords();
    if (typeof loadStats === "function") loadStats();
  } catch (e) {
    if (msg) msg.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    else alert(e.message);
  }
}

let currentSuggestedRetest = null;

async function openCase(idCard) {
  currentCaseId = idCard;
  try {
    const data = await api(`/api/cases/${encodeURIComponent(idCard)}`);
    const p = data.profile;
    const latest = data.latest;
    const panel = document.getElementById("casePanel");
    if (!panel) { alert("找不到個案面板"); return; }
    panel.style.display = "block";
    const masked = (p.id_card || "").length >= 6 ? (p.id_card.slice(0,6) + "****") : (p.id_card || "");
    const av = document.getElementById("caseAvatar");
    if (av) av.textContent = (p.user_name || "長").slice(0,1);
    const nameEl = document.getElementById("caseName");
    if (nameEl) nameEl.innerHTML = `${p.user_name} <span class="text-primary fs-6">${masked}</span> ${stageBadge(latest.sarcopenia_stage)}`;
    const metaEl = document.getElementById("caseMeta");
    if (metaEl) metaEl.innerHTML =
      `${p.gender === "M" ? "男性" : "女性"} · ${p.age || "-"} 歲 · 身高 ${p.height || "-"} cm · 體重 ${p.weight || "-"} kg · BMI: ${p.bmi || "-"} · <span class="text-primary">最新檢測：${latest.measure_time || "-"}</span>`;
    const cnt = document.getElementById("caseCountBadge");
    if (cnt) cnt.textContent = `累計量測紀錄：${data.total_records || 0} 次`;
    const tag = document.getElementById("caseChartTag");
    if (tag) tag.textContent = `個案：${p.user_name}（${masked}）`;
    const btnPrint = document.getElementById("btnPrintReport");
    if (btnPrint) btnPrint.onclick = () => { openCaseReport(true); };

    const isMale = p.gender === "M";
    const sex = isMale ? "男" : "女";
    const metrics = [
      { icon:"💪", label: "握力測量", val: latest.grip_strength, unit: "kg", hint: `${sex} ≥ ${isMale ? 28 : 18} kg`, std: isMale ? 28 : 18, higherBetter: true },
      { icon:"↑", label: "五次坐站", val: latest.chair_stand_time, unit: "秒", hint: "標準值：< 12 秒", std: 12, higherBetter: false },
      { icon:"🚶", label: "走路時間", val: latest.walking_time, unit: "秒", hint: "標準值：< 20 秒", std: 20, higherBetter: false },
      { icon:"🦴", label: "骨骼肌量 SMI", val: latest.smi, unit: "kg/m²", hint: `${sex} ≥ ${isMale ? 7.0 : 5.7} kg/m²`, std: isMale ? 7.0 : 5.7, higherBetter: true },
      { icon:"❤", label: "血壓（收縮/舒張）", val: latest.systolic ? `${latest.systolic} / ${latest.diastolic || "-"}` : null, unit: "mmHg", hint: "標準: 120/80 mmHg", note: latest.systolic && latest.systolic < 140 ? "血壓正常平穩" : (latest.systolic ? "血壓偏高" : "") },
      { icon:"♡", label: "心率脈搏", val: latest.pulse, unit: "bpm", hint: "安靜心率: 60~100 bpm", note: latest.pulse && latest.pulse >= 60 && latest.pulse <= 100 ? "正常安靜心率" : "" },
      { icon:"●", label: "體脂率", val: latest.body_fat, unit: "%", hint: isMale ? "男 10~20%" : "女 23~36.9%" },
      { icon:"▢", label: "體位 BMI", val: latest.bmi, unit: "", hint: "衛福部: 18.5 ~ 24.0", note: latest.bmi && latest.bmi >= 18.5 && latest.bmi < 24 ? "標準體位" : "" },
    ];
    const box = document.getElementById("caseMetrics");
    if (!box) return;
    box.innerHTML = metrics.map((m) => {
      let note = m.note || "";
      if (m.std != null && m.val != null && !note) {
        const pass = m.higherBetter ? Number(m.val) >= m.std : Number(m.val) < m.std;
        note = pass ? "達標" : "未達標";
      }
      const noteHtml = note ? `<div class="small ${String(note).includes("未")||String(note).includes("偏高") ? "text-danger" : "text-success"}">${note}</div>` : "";
      return `<div class="col-6 col-md-3"><div class="photo-metric">
        <div class="d-flex justify-content-between small text-muted"><span>${m.icon} ${m.label}</span><span>${m.hint || ""}</span></div>
        <div class="val">${m.val != null ? m.val : "-"} <small class="fs-6 text-muted fw-normal">${m.unit || ""}</small></div>
        ${noteHtml}
      </div></div>`;
    }).join("");

    
    
    // 前後測比較（後測區）
    let progBox = document.getElementById("caseProgressBox");
    if (!progBox) {
      progBox = document.createElement("div");
      progBox.id = "caseProgressBox";
      progBox.className = "mt-3 mb-3";
      const metricsEl = document.getElementById("caseMetrics");
      if (metricsEl && metricsEl.parentNode) {
        metricsEl.parentNode.insertBefore(progBox, metricsEl.nextSibling);
      }
    }
    const prog = data.progress;
    if (prog && prog.available) {
      const rows = (prog.metrics || []).map((m) => {
        let badge = '<span class="badge bg-secondary">—</span>';
        if (m.status === "進步") badge = '<span class="badge bg-success">進步</span>';
        else if (m.status === "退步") badge = '<span class="badge bg-danger">退步</span>';
        else if (m.status === "持平") badge = '<span class="badge bg-warning text-dark">持平</span>';
        const d = m.delta == null ? "-" : (m.delta > 0 ? "+" + m.delta : String(m.delta));
        return `<tr>
          <td class="small">${m.label}</td>
          <td class="small">${m.before != null ? m.before : "-"}</td>
          <td class="small fw-semibold">${m.after != null ? m.after : "-"}</td>
          <td class="small">${d}</td>
          <td>${badge}</td>
        </tr>`;
      }).join("");
      const st = prog.stage || {};
      let stBadge = '<span class="badge bg-secondary">—</span>';
      if (st.status === "進步") stBadge = '<span class="badge bg-success">進步</span>';
      else if (st.status === "退步") stBadge = '<span class="badge bg-danger">退步</span>';
      else if (st.status === "持平") stBadge = '<span class="badge bg-warning text-dark">持平</span>';
      const ex = prog.exercise || {};
      const typeLines = Object.keys(ex.by_type || {}).map((k) => `${k} ${ex.by_type[k]} 次`).join("、") || "無";
      const exRows = (ex.items || []).slice(-8).reverse().map((it) =>
        `<tr>
          <td class="small">${it.date || "-"}</td>
          <td class="small">${it.machine_name || it.type || "-"}</td>
          <td class="small">${it.duration_sec != null ? Math.round(it.duration_sec / 60 * 10) / 10 + " 分" : "-"}</td>
          <td class="small">${it.calories != null ? it.calories : "-"}</td>
        </tr>`
      ).join("");
      progBox.innerHTML = `
        <div class="card border-primary border-opacity-25 shadow-sm">
          <div class="card-header bg-primary bg-opacity-10 py-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span class="fw-bold"><i class="bi bi-clipboard2-data me-1"></i>前後測比較（後測區）</span>
            <span class="small text-muted">${prog.pre?.measure_date || "-"} → ${prog.post?.measure_date || "-"}</span>
          </div>
          <div class="card-body">
            <p class="small mb-3">${prog.summary_text || ""}</p>
            <div class="table-responsive">
              <table class="table table-sm align-middle mb-3">
                <thead class="table-light">
                  <tr><th>項目</th><th>前測</th><th>後測</th><th>變化</th><th>結果</th></tr>
                </thead>
                <tbody>
                  ${rows}
                  <tr>
                    <td class="small">肌少症分期</td>
                    <td class="small">${st.before || "-"}</td>
                    <td class="small fw-semibold">${st.after || "-"}</td>
                    <td class="small">—</td>
                    <td>${stBadge}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="rounded p-3 mb-2" style="background:#f0f9ff">
              <div class="fw-semibold small mb-1"><i class="bi bi-bicycle me-1"></i>期間運動（前測日至後測日）</div>
              <div class="small">共 <b>${ex.sessions || 0}</b> 次 · 約 <b>${ex.total_duration_min || 0}</b> 分鐘 · 熱量 <b>${ex.total_calories || 0}</b> kcal</div>
              <div class="small text-muted">類型：${typeLines}</div>
            </div>
            ${exRows ? `<div class="table-responsive"><table class="table table-sm mb-0">
              <thead class="table-light"><tr><th>日期</th><th>器材／類型</th><th>時數</th><th>kcal</th></tr></thead>
              <tbody>${exRows}</tbody></table></div>` : '<div class="small text-muted">此區間尚無運動輔具上傳紀錄。</div>'}
          </div>
        </div>`;
      progBox.style.display = "block";
    } else {
      progBox.innerHTML = `
        <div class="alert alert-light border small mb-0">
          <i class="bi bi-info-circle me-1"></i>
          <b>前後測比較</b>：${(prog && prog.reason) ? prog.reason : "至少需要 2 筆檢測（前測＋後測）才會顯示進步分析。"}
        </div>`;
      progBox.style.display = "block";
    }

    const hist = [...data.history].reverse();
    const dates = hist.map((h) => (h.measure_date || "").slice(5) || h.measure_time || "-");
    const gripStd = isMale ? 28 : 18;
    const smiStd = isMale ? 7.0 : 5.7;

    function renderMetricChart(elId, title, values, unit, color, std, higherBetter) {
      const el = document.getElementById(elId);
      if (!el) return;
      const chart = echarts.getInstanceByDom(el) || echarts.init(el);
      const nums = values.map((v) => (v == null || v === "" ? null : Number(v)));
      const latestVal = [...nums].reverse().find((v) => v != null);
      const pass = latestVal == null || std == null ? null : (higherBetter ? latestVal >= std : latestVal < std);
      chart.setOption({
        title: {
          text: title,
          subtext: latestVal == null ? "尚無資料" : (`最新 ${latestVal} ${unit}` + (pass == null ? "" : (pass ? " · 達標" : " · 未達標"))),
          left: 8,
          top: 2,
          textStyle: { fontSize: 13, color: "#334155", fontWeight: 700 },
          subtextStyle: { fontSize: 11, color: pass === false ? "#dc2626" : "#0f766e" },
        },
        tooltip: { trigger: "axis" },
        grid: { left: 44, right: 16, top: 48, bottom: 28 },
        xAxis: {
          type: "category",
          data: dates,
          axisTick: { show: false },
          axisLine: { lineStyle: { color: "#e2e8f0" } },
          axisLabel: { color: "#94a3b8", fontSize: 10 },
        },
        yAxis: {
          type: "value",
          name: unit,
          nameTextStyle: { color: "#94a3b8", fontSize: 10 },
          splitLine: { lineStyle: { color: "#f1f5f9" } },
          axisLabel: { color: "#94a3b8", fontSize: 10 },
        },
        series: [{
          type: hist.length <= 1 ? "bar" : "line",
          data: nums,
          barMaxWidth: 36,
          smooth: true,
          symbol: "circle",
          symbolSize: 8,
          lineStyle: { width: 3, color },
          itemStyle: { color, borderRadius: [6, 6, 0, 0] },
          areaStyle: hist.length > 1 ? { color: color + "22" } : undefined,
          markLine: std != null ? {
            silent: true,
            symbol: "none",
            lineStyle: { type: "dashed", color: "#94a3b8" },
            label: { formatter: `標準 ${std}`, fontSize: 10, color: "#64748b" },
            data: [{ yAxis: std }],
          } : undefined,
        }],
      }, true);
      window.addEventListener("resize", () => chart.resize());
    }

    renderMetricChart("caseChartGrip", "握力", hist.map((h) => h.grip_strength), "kg", "#2bb8a8", gripStd, true);
    renderMetricChart("caseChartChair", "五次坐站", hist.map((h) => h.chair_stand_time), "秒", "#f08a4b", 12, false);
    renderMetricChart("caseChartWalk", "走路時間", hist.map((h) => h.walking_time), "秒", "#8ea4f5", 20, false);
    renderMetricChart("caseChartSmi", "骨骼肌量 SMI", hist.map((h) => h.smi), "kg/m²", "#e06b8a", smiStd, true);

    const caseEl = document.getElementById("caseTrendChart");
    const chart = echarts.getInstanceByDom(caseEl) || echarts.init(caseEl);
    const g = latest.grip_strength != null ? Number(latest.grip_strength) : null;
    const c = latest.chair_stand_time != null ? Number(latest.chair_stand_time) : null;
    const w = latest.walking_time != null ? Number(latest.walking_time) : null;
    const sm = latest.smi != null ? Number(latest.smi) : null;
    function pctHigher(val, std) {
      if (val == null || !std) return 0;
      return Math.round(Math.max(0, Math.min(150, (val / std) * 100)));
    }
    function pctLower(val, std) {
      if (val == null || !std) return 0;
      return Math.round(Math.max(0, Math.min(150, (std / Math.max(val, 0.01)) * 100)));
    }
    const items = [
      { name: "握力", pct: pctHigher(g, gripStd), raw: g == null ? "-" : g + " kg", ok: g != null && g >= gripStd },
      { name: "五次坐站", pct: pctLower(c, 12), raw: c == null ? "-" : c + " 秒", ok: c != null && c < 12 },
      { name: "走路時間", pct: pctLower(w, 20), raw: w == null ? "-" : w + " 秒", ok: w != null && w < 20 },
      { name: "SMI", pct: pctHigher(sm, smiStd), raw: sm == null ? "-" : sm + " kg/m²", ok: sm != null && sm >= smiStd },
    ];
    chart.setOption({
      title: {
        text: "最新檢測達標率（100% = 剛好達到標準）",
        left: 8,
        top: 4,
        textStyle: { fontSize: 13, color: "#334155", fontWeight: 700 },
      },
      tooltip: {
        trigger: "axis",
        formatter: (p) => {
          const i = items[p[0].dataIndex];
          return `${i.name}<br/>實測：${i.raw}<br/>達標率：${i.pct}%`;
        },
      },
      grid: { left: 80, right: 56, top: 40, bottom: 24 },
      xAxis: {
        type: "value",
        max: 150,
        axisLabel: { formatter: "{value}%" },
        splitLine: { lineStyle: { color: "#f1f5f9" } },
      },
      yAxis: {
        type: "category",
        data: items.map((i) => i.name),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: "#475569" },
      },
      series: [{
        type: "bar",
        data: items.map((i) => ({
          value: i.pct,
          itemStyle: { color: i.ok ? "#2bb8a8" : "#f08a4b", borderRadius: [0, 8, 8, 0] },
        })),
        barWidth: 16,
        markLine: {
          silent: true,
          symbol: "none",
          lineStyle: { type: "dashed", color: "#94a3b8" },
          label: { formatter: "標準 100%", fontSize: 10 },
          data: [{ xAxis: 100 }],
        },
        label: {
          show: true,
          position: "right",
          formatter: (p) => items[p.dataIndex].raw,
          color: "#64748b",
          fontSize: 11,
        },
      }],
    }, true);
    window.addEventListener("resize", () => chart.resize());

    // 運動／復健建議
    const adv = data.exercise_advice;
    currentSuggestedRetest = data.suggested_retest_date || null;
    const advBox = document.getElementById("exerciseAdviceBox");
    if (adv && advBox) {
      advBox.style.display = "block";
      document.getElementById("exerciseTitle").textContent = adv.title || "運動建議";
      document.getElementById("exerciseSummary").textContent = adv.summary || "";
      document.getElementById("exerciseItems").innerHTML = (adv.items || []).map((t) => `<li>${t}</li>`).join("");
      document.getElementById("exerciseRetest").textContent = currentSuggestedRetest || "-";
      // 若關懷下次日期空白，自動帶入建議日
      const nextInp = document.getElementById("careNextDate");
      if (nextInp && !nextInp.value && currentSuggestedRetest) {
        nextInp.value = currentSuggestedRetest;
      }
    } else if (advBox) {
      advBox.style.display = "none";
    }

    const notes = data.care_notes || [];
    document.getElementById("careNotesList").innerHTML = notes.length
      ? notes.map((n) => `
        <div class="border-bottom py-1">
          <span class="text-muted">${n.created_at ? n.created_at.replace("T", " ").slice(0, 16) : ""} · ${n.created_by || ""}</span>
          ${n.next_follow_date ? `<span class="badge bg-info text-dark ms-1">下次 ${n.next_follow_date}</span>` : ""}
          <div>${n.content}</div>
        </div>
      `).join("")
      : '<div class="text-muted">尚無關懷紀錄</div>';

    // 個案客製運動輔具建議
    const eqPlan = data.equipment_plan || {};
    _caseEqItems = eqPlan.items || [];
    _caseEqIsCustom = !!eqPlan.is_custom;
    renderCaseEqEditor();
    const hint = document.getElementById("caseEqSourceHint");
    if (hint) {
      let base = _caseEqIsCustom
        ? '<span class="text-success">目前為「此個案客製」內容，異常通報會優先使用。</span>'
        : '<span class="text-muted">目前為系統依數據自動產生。管理員可改成此人專用後儲存。</span>';
      const ph = Array.isArray(eqPlan.plan_history) ? eqPlan.plan_history : [];
      if (ph.length) {
        const lines = ph.slice().reverse().slice(0, 6).map((h) => {
          const who = _eqOperatorLabel(h.by || "");
          const when = fmtTaiwanTime(h.at || "").slice(0, 16);
          const act = h.action === "reset" ? "恢復自動" : (h.action === "save" ? "儲存客製" : (h.action || "操作"));
          const note = h.note ? `（${h.note}）` : "";
          return `<div class="small text-muted">· ${when || "-"}　${who || "-"}　${act}${note}</div>`;
        }).join("");
        base += `<div class="mt-1"><div class="small fw-semibold">整體操作歷程</div>${lines}</div>`;
      }
      hint.innerHTML = base;
    }
    const eqMsg = document.getElementById("caseEqMsg");
    if (eqMsg) eqMsg.textContent = "";
  } catch (e) {
    alert(e.message);
  }
}

let _caseEqItems = [];
let _caseEqIsCustom = false;

function _eqOperatorLabel(username) {
  if (!username) return "";
  if (currentUser && username === currentUser.username) {
    return currentUser.display_name || username;
  }
  const map = {
    littlesheep: "復健師 littlesheep",
    littlethanks: "littlethanks",
    bonnie: "Bonnie",
    chrisavicii: "Chris",
    Netown: "Netown",
  };
  return map[username] || username;
}

function _caseEqCardHtml(it, idx) {
  const createdBy = it.added_by || "";
  const updatedBy = it.updated_by || "";
  const createdAt = fmtTaiwanTime(it.added_at || "").slice(0, 16);
  const updatedAt = fmtTaiwanTime(it.updated_at || it.added_at || "").slice(0, 16);
  let meta = "";
  // 整理歷程：去重；若只有「建立當下」的假編輯，不顯示修改
  const rawHist = Array.isArray(it.history) ? it.history.filter((h) => h && h.action === "edit") : [];
  const seen = new Set();
  const hist = [];
  rawHist.forEach((h) => {
    const key = `${h.by || ""}|${h.at || ""}|${h.action || ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    hist.push(h);
  });
  // 真正的後續修改：歷程中有與建立時間不同的編輯，或修改者/時間與建立不同
  const createdKey = `${createdBy}|${(it.added_at || "").toString().slice(0, 16)}`;
  const realEdits = hist.filter((h) => {
    const k = `${h.by || ""}|${(h.at || "").toString().slice(0, 16)}`;
    return k !== createdKey && (h.at || "") !== (it.added_at || "");
  });
  const reallyUpdated = realEdits.length > 0
    || (updatedBy && createdBy && updatedBy !== createdBy)
    || (it.updated_at && it.added_at && String(it.updated_at).slice(0, 16) !== String(it.added_at).slice(0, 16));

  if (!createdBy && !updatedBy) {
    meta = `<span class="badge bg-secondary ms-2">系統建議（尚未有人工編輯紀錄）</span>`;
  } else {
    const cLabel = _eqOperatorLabel(createdBy);
    const uLabel = _eqOperatorLabel(updatedBy || createdBy);
    if (createdBy && !reallyUpdated) {
      meta = `<span class="badge bg-success text-white ms-2">建立：${cLabel}${createdAt ? " · " + createdAt : ""}</span>`;
    } else if (createdBy && reallyUpdated) {
      meta = `<span class="badge bg-success text-white ms-2">建立：${cLabel || "—"}${createdAt ? " · " + createdAt : ""}</span>`
        + `<span class="badge bg-primary ms-1">最後修改：${uLabel}${updatedAt ? " · " + updatedAt : ""}</span>`;
    } else {
      meta = `<span class="badge bg-primary ms-2">最後修改：${uLabel}${updatedAt ? " · " + updatedAt : ""}</span>`;
    }
  }
  let histHtml = "";
  if (reallyUpdated && realEdits.length) {
    const lines = realEdits.slice().reverse().slice(0, 8).map((h) => {
      const who = _eqOperatorLabel(h.by || "");
      const when = fmtTaiwanTime(h.at || "").slice(0, 16);
      return `<div class="small text-muted">· ${when || "-"}　${who || "-"}　編輯</div>`;
    }).join("");
    histHtml = `<div class="mt-1 mb-1 border-top pt-1"><div class="small fw-semibold text-secondary">編輯歷程</div>${lines}</div>`;
  }
  return `
    <div class="border rounded p-2 bg-white" data-case-eq-idx="${idx}">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <div class="d-flex flex-wrap align-items-center gap-1">
          <strong class="small text-primary">#${idx + 1}</strong>
          ${meta}
        </div>
        <button type="button" class="btn btn-sm btn-outline-danger py-0 admin-only" onclick="removeCaseEqRow(${idx})">刪除</button>
      </div>
      ${histHtml || ""}
      <div class="row g-2">
        <div class="col-md-4">
          <label class="form-label small mb-0">器材名稱</label>
          <input class="form-control form-control-sm case-eq-name" value="${(it.name || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="col-md-8">
          <label class="form-label small mb-0">為什麼適合此人</label>
          <input class="form-control form-control-sm case-eq-why" value="${(it.why || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="col-md-6">
          <label class="form-label small mb-0">怎麼用</label>
          <textarea class="form-control form-control-sm case-eq-how" rows="2">${it.how || ""}</textarea>
        </div>
        <div class="col-md-6">
          <label class="form-label small mb-0">注意事項</label>
          <textarea class="form-control form-control-sm case-eq-caution" rows="2">${it.caution || ""}</textarea>
        </div>
      </div>
    </div>`;
}

function renderCaseEqEditor() {
  const box = document.getElementById("caseEqEditor");
  if (!box) return;
  box.innerHTML = _caseEqItems.map((it, i) => _caseEqCardHtml(it, i)).join("")
    || '<div class="text-muted small">尚無項目，請按「新增一筆」後儲存為此個案專用。</div>';
}

function _normEqText(s) {
  return String(s == null ? "" : s).replace(/\r\n/g, "\n").trim();
}

function _collectCaseEqFromDom() {
  const cards = document.querySelectorAll("#caseEqEditor [data-case-eq-idx]");
  const items = [];
  const now = nowTaiwanTime();
  const me = (currentUser && currentUser.username) || "unknown";
  cards.forEach((card, idx) => {
    const name = _normEqText(card.querySelector(".case-eq-name")?.value);
    if (!name) return;
    const orig = _caseEqItems[idx] || {};
    const why = _normEqText(card.querySelector(".case-eq-why")?.value);
    const how = _normEqText(card.querySelector(".case-eq-how")?.value);
    const caution = _normEqText(card.querySelector(".case-eq-caution")?.value);
    const contentChanged =
      _normEqText(orig.name) !== name
      || _normEqText(orig.why) !== why
      || _normEqText(orig.how) !== how
      || _normEqText(orig.caution) !== caution;

    // 沒改過的項目：完全保留原狀態（系統建議就維持系統建議）
    if (!contentChanged) {
      items.push({
        id: orig.id || ("ceq_" + (items.length + 1)),
        name, why, how, caution,
        added_by: orig.added_by || null,
        added_at: orig.added_at || null,
        updated_by: orig.updated_by || null,
        updated_at: orig.updated_at || null,
        history: Array.isArray(orig.history) ? orig.history.slice(-20) : [],
        is_system: !orig.added_by,
      });
      return;
    }

    // 有改內容的項目才寫入操作者
    const hist = Array.isArray(orig.history) ? orig.history.slice() : [];
    const firstTouch = !orig.added_by;
    if (!firstTouch) {
      hist.push({ by: me, at: now, action: "edit" });
    }
    items.push({
      id: orig.id || ("ceq_" + (items.length + 1)),
      name, why, how, caution,
      added_by: orig.added_by || me,
      added_at: orig.added_at || now,
      updated_by: firstTouch ? null : me,
      updated_at: firstTouch ? null : now,
      history: hist.slice(-20),
      is_system: false,
    });
  });
  return items;
}

function addCaseEqRow() {
  _caseEqItems = _collectCaseEqFromDom();
  const me = (currentUser && currentUser.username) || "unknown";
  const now = nowTaiwanTime();
  _caseEqItems.push({
    name: "新器材",
    why: "",
    how: "",
    caution: "",
    added_by: me,
    added_at: now,
    updated_by: me,
    updated_at: now,
  });
  renderCaseEqEditor();
}

function removeCaseEqRow(idx) {
  _caseEqItems = _collectCaseEqFromDom();
  _caseEqItems.splice(idx, 1);
  renderCaseEqEditor();
}

async function saveCaseEquipment() {
  if (!currentCaseId) return;
  const msg = document.getElementById("caseEqMsg");
  const items = _collectCaseEqFromDom();
  if (!items.length) {
    if (msg) msg.innerHTML = '<span class="text-danger">請至少保留一筆</span>';
    return;
  }
  try {
    const data = await api(`/api/cases/${encodeURIComponent(currentCaseId)}/equipment`, {
      method: "PUT",
      body: JSON.stringify({ items }),
    });
    _caseEqItems = data.items || items;
    _caseEqIsCustom = true;
    renderCaseEqEditor();
    const hint = document.getElementById("caseEqSourceHint");
    if (hint) hint.innerHTML = '<span class="text-success">已儲存為「此個案客製」，異常通報會優先使用。</span>';
    if (msg) msg.innerHTML = '<span class="text-success">已儲存此人專用建議</span>';
  } catch (e) {
    if (msg) msg.innerHTML = `<span class="text-danger">${e.message}</span>`;
  }
}

async function resetCaseEquipment() {
  if (!currentCaseId) return;
  if (!confirm("確定刪除此個案的客製建議，改回系統依數據自動產生？")) return;
  const msg = document.getElementById("caseEqMsg");
  try {
    await api(`/api/cases/${encodeURIComponent(currentCaseId)}/equipment`, { method: "DELETE" });
    // 重新載入個案以取得自動建議
    await openCase(currentCaseId);
    if (msg) msg.innerHTML = '<span class="text-success">已恢復系統自動建議</span>';
  } catch (e) {
    if (msg) msg.innerHTML = `<span class="text-danger">${e.message}</span>`;
  }
}

function fillSuggestedRetest() {
  if (currentSuggestedRetest) {
    document.getElementById("careNextDate").value = currentSuggestedRetest;
  }
}

async function openCaseReport(doPrint) {
  if (!currentCaseId) return;
  try {
    const res = await api(
      `/api/cases/${encodeURIComponent(currentCaseId)}/report`,
      { raw: true }
    );
    if (!res.ok) {
      let msg = "無法載入報告";
      try {
        const j = await res.json();
        msg = j.detail || msg;
      } catch (_) {}
      throw new Error(msg);
    }
    const html = await res.text();
    const w = window.open("", "_blank");
    if (!w) {
      alert("請允許瀏覽器彈出視窗後再試一次");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
    if (doPrint) {
      setTimeout(() => {
        try {
          w.focus();
          w.print();
        } catch (_) {}
      }, 400);
    }
  } catch (e) {
    alert(e.message || "開啟報告失敗");
  }
}

async function downloadCasePdf() {
  if (!currentCaseId) return;
  try {
    await downloadBlob(
      `/api/cases/${encodeURIComponent(currentCaseId)}/report.pdf`,
      `babymomo_${currentCaseId}.pdf`
    );
  } catch (e) {
    // 伺服器 PDF 失敗時：開啟報告並引導「另存為 PDF」
    console.warn("PDF API failed, fallback print", e);
    alert("將開啟報告視窗，請在列印對話框選擇「另存為 PDF」或「儲存為 PDF」");
    await openCaseReport(true);
  }
}

async function downloadBackup() {
  const msg = document.getElementById("backupMsg");
  try {
    if (msg) msg.textContent = "準備下載…";
    await downloadBlob("/api/admin/backup", "babymomo_backup.db");
    if (msg) msg.innerHTML = '<span class="text-success">備份已開始下載</span>';
  } catch (e) {
    if (msg) msg.innerHTML = `<span class="text-danger">${e.message}</span>`;
    else alert(e.message);
  }
}

function closeCase() {
  document.getElementById("casePanel").style.display = "none";
  currentCaseId = null;
}

function printCaseReport() {
  openCaseReport(true);
}

async function addCareNote() {
  if (!currentCaseId) {
    alert("請先開啟個案");
    return;
  }
  const input = document.getElementById("careNoteInput");
  const content = (input && input.value || "").trim();
  if (!content) {
    alert("請輸入關懷內容");
    return;
  }
  const nextEl = document.getElementById("careNextDate");
  const next = (nextEl && nextEl.value) || null;
  try {
    await api("/api/care-notes", {
      method: "POST",
      body: JSON.stringify({
        id_card: currentCaseId,
        content,
        note_type: "followup",
        next_follow_date: next,
      }),
    });
    if (input) input.value = "";
    alert("關懷紀錄已新增");
    await openCase(currentCaseId);
  } catch (e) {
    alert("新增關懷失敗：" + (e.message || e));
  }
}

async function doImport() {
  const fileInput = document.getElementById("importFile");
  if (!fileInput.files.length) {
    alert("請選擇檔案");
    return;
  }
  const fd = new FormData();
  fd.append("file", fileInput.files[0]);
  const box = document.getElementById("importResult");
  box.innerHTML = '<div class="alert alert-info">匯入中...</div>';
  try {
    const res = await fetch(API + "/api/import", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "匯入失敗");
    box.innerHTML = `
      <div class="alert alert-success">
        成功 <strong>${data.success}</strong> · 略過 <strong>${data.skipped}</strong> ·
        自動刪除重複 <strong>${data.deleted || 0}</strong> · 失敗 <strong>${data.failed}</strong>
      </div>
      ${data.messages.length ? `<ul class="small text-danger">${data.messages.map((m) => `<li>${m}</li>`).join("")}</ul>` : ""}
    `;
    loadStats();
    loadAlertCount();
  } catch (e) {
    box.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
  }
}

async function doDedupe() {
  if (!confirm("將掃描並刪除重複檢測紀錄（同一人同一天只留最新一筆；完全相同的資料也會刪）。確定嗎？")) return;
  const box = document.getElementById("importResult");
  box.innerHTML = '<div class="alert alert-info">審核中...</div>';
  try {
    const data = await api("/api/dedupe", { method: "POST" });
    const msgs = (data.messages || []).slice(0, 8).map(m => `<div class="small text-muted">${m}</div>`).join("");
    box.innerHTML = `<div class="alert alert-success">已刪除重複 <strong>${data.deleted || 0}</strong> 筆${msgs}</div>`;
    loadStats();
    if (typeof loadDuplicates === "function") loadDuplicates();
    if (typeof loadRecords === "function") loadRecords();
  } catch (e) {
    box.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
  }
}

function exportCSV() {
  const q = document.getElementById("searchQ").value.trim();
  const start = document.getElementById("recStart").value;
  const end = document.getElementById("recEnd").value;
  let url = API + "/api/export/csv?";
  if (q) url += `q=${encodeURIComponent(q)}&`;
  if (start) url += `start_date=${start}&`;
  if (end) url += `end_date=${end}&`;
  fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => r.blob())
    .then((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "babymomo_export.csv";
      a.click();
    });
}

async function loadPeriodReport() {
  const start = document.getElementById("repStart").value;
  const end = document.getElementById("repEnd").value;
  let url = "/api/report/period?";
  if (start) url += `start_date=${start}&`;
  if (end) url += `end_date=${end}&`;
  const box = document.getElementById("periodReportBox");
  try {
    const r = await api(url);
    const stages = r.stage_counts || {};
    box.innerHTML = `
      <h6 class="fw-bold">期間報表摘要</h6>
      <p class="mb-1">區間：${r.start_date || "不限"} ～ ${r.end_date || "不限"}</p>
      <p class="mb-1">檢測總筆數：<strong>${r.total_records}</strong></p>
      <p class="mb-1">列冊人數：<strong>${r.unique_users}</strong></p>
      <p class="mb-1">有異常人數：<strong class="text-danger">${r.abnormal_users}</strong></p>
      <p class="mb-1">分期分布：
        ${Object.keys(stages).map((k) => `${k} ${stages[k]}`).join("　") || "無"}
      </p>
      <p class="small text-muted mb-0">產生時間：${r.generated_at} · 操作者：${r.operator}</p>
    `;
  } catch (e) {
    box.innerHTML = `<div class="text-danger">${e.message}</div>`;
  }
}

async function loadAlertCount() {
  try {
    const data = await api("/api/alerts?page_size=1");
    const nUnhandled = Number(data.unhandled || 0);
    const nTotal = Number(data.total_all != null ? data.total_all : (data.total || 0));
    // 角標改顯示「全部異常通報」筆數（與列表一致），未處理數放在 title
    ["alertBadge", "alertNavBadge"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (nTotal > 0) {
        el.style.display = "";
        el.textContent = nTotal > 99 ? "99+" : String(nTotal);
        el.title = `異常通報共 ${nTotal} 則（其中未處理 ${nUnhandled} 則）`;
        if (nUnhandled > 0) {
          el.classList.add("bg-danger");
          el.classList.remove("bg-secondary");
        } else {
          el.classList.remove("bg-danger");
          el.classList.add("bg-secondary");
        }
      } else {
        el.style.display = "none";
      }
    });
  } catch (e) { /* ignore */ }
}

// 定時刷新角標，讓數字跟著真實資料變
if (typeof window.__alertCountTimer === "undefined") {
  window.__alertCountTimer = setInterval(() => {
    if (typeof token === "string" && token) loadAlertCount();
  }, 30000);
}

async function loadAlerts() {
  const onlyUnhandled = document.getElementById("alertOnlyUnhandled")?.checked;
  const aq = document.getElementById("alertQ")?.value?.trim() || "";
  const aStart = document.getElementById("alertStart")?.value || "";
  const aEnd = document.getElementById("alertEnd")?.value || "";
  const aStage = document.getElementById("alertStage")?.value || "";
  let url = "/api/alerts?page_size=100";
  if (onlyUnhandled) url += "&only_unhandled=true";
  if (aq) url += `&q=${encodeURIComponent(aq)}`;
  if (aStart) url += `&start_date=${encodeURIComponent(aStart)}`;
  if (aEnd) url += `&end_date=${encodeURIComponent(aEnd)}`;
  if (aStage) url += `&stage=${encodeURIComponent(aStage)}`;
  const box = document.getElementById("alertsList");
  if (!box) return;
  box.innerHTML = '<div class="text-muted">載入中...</div>';
  try {
    const data = await api(url);
    loadAlertCount();
    if (!data.items || data.items.length === 0) {
      box.innerHTML = '<div class="alert alert-success">目前沒有異常通報。</div>';
      return;
    }
    const nUnhandled = Number(data.unhandled || 0);
    const nTotal = Number(data.total_all != null ? data.total_all : (data.total || data.items.length));
    const summary = `<div class="alert alert-light border mb-3 py-2 small">
      異常通報共 <strong>${nTotal}</strong> 則，其中未處理 <strong class="text-danger">${nUnhandled}</strong> 則。
      若要推播到官方 LINE，請在各則通報按「傳 LINE」。
    </div>`;
    box.innerHTML = summary + data.items.map((a) => {
      const sevClass = a.severity === "critical" ? "border-danger" : a.severity === "warning" ? "border-warning" : "border-info";
      const sevBadge = a.severity === "critical" ? "bg-danger" : a.severity === "warning" ? "bg-warning text-dark" : "bg-info";
      const v = a.vitals || {};
      const g = (v.gender || "").toUpperCase();
      const gripFail = v.grip_strength != null && ((g === "M" || g === "男") ? v.grip_strength < 28 : (g === "F" || g === "女") ? v.grip_strength < 18 : false);
      const chairFail = v.chair_stand_time != null && v.chair_stand_time > 12;
      const walkFail = v.walking_time != null && v.walking_time > 18;
      const smiFail = v.smi != null && ((g === "M" || g === "男") ? v.smi < 7.0 : (g === "F" || g === "女") ? v.smi < 5.7 : false);
      const bpFail = v.bp_status && v.bp_status !== "血壓正常" && v.bp_status !== "未量測";
      const fatFail = v.body_fat != null && (
        (g === "M" || g === "男") ? (v.body_fat < 10 || v.body_fat > 20) :
        (g === "F" || g === "女") ? (v.body_fat < 23 || v.body_fat > 36.9) : false
      );
      const bmiFail = v.bmi != null && (v.bmi < 18.5 || v.bmi >= 24);
      const handled = a.is_handled
        ? `<span class="badge bg-success">已處理 by ${a.handled_by || "-"}</span>`
        : `<button class="btn btn-sm btn-primary" data-alert-id="${a.id}" onclick="handleAlert(${a.id})">標記已關懷</button>`;
      return `<div class="card mb-3 ${sevClass}" style="border-left-width:5px">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-start gap-2 flex-wrap mb-2">
            <div>
              ${!a.is_handled ? `<input type="checkbox" class="form-check-input me-2 alert-check" value="${a.id}" />` : ""}
              <span class="badge ${sevBadge} me-1">${a.severity === "critical" ? "緊急" : a.severity === "warning" ? "注意" : "提醒"}</span>
              <span class="badge ${stageClass(a.sarcopenia_stage)}">${a.sarcopenia_stage || "-"}</span>
              <strong class="ms-1">${a.user_name}</strong>
              <span class="text-muted small">（${a.id_card}）</span>
              <div class="small text-muted mt-1">檢測 ${v.measure_time || a.measure_time || fmtTaiwanTime(a.created_at) || "-"} · 異常 ${a.abnormal_count || 0} 項 · 標準依據：${g === "M" || g === "男" ? "男" : (g === "F" || g === "女" ? "女" : "")}${v.age != null ? " " + v.age + "歲" : ""}</div>
            </div>
            <div class="d-flex gap-2 flex-wrap">
              <button class="btn btn-sm btn-outline-secondary" onclick="goCaseDetail('${a.id_card}')">看個案</button>
              <button class="btn btn-sm btn-outline-success" onclick="pushAlertLine(${a.id})"><i class="bi bi-line"></i> 傳 LINE</button>
              ${handled}
            </div>
          </div>
          <div class="row g-2 mb-2">
            ${vitalCard("握力", v.grip_strength, "kg", gripFail, g === "M" || g === "男" ? "標準 ≥ 28" : (g === "F" || g === "女" ? "標準 ≥ 18" : ""))}
            ${vitalCard("五次坐站", v.chair_stand_time, "秒", chairFail, "標準 < 12")}
            ${vitalCard("走路時間", v.walking_time, "秒", walkFail, "標準 < 20")}
            ${vitalCard("骨骼肌量 SMI", v.smi, "kg/m²", smiFail, g === "M" || g === "男" ? "標準 ≥ 7.0" : (g === "F" || g === "女" ? "標準 ≥ 5.7" : ""))}
            ${vitalCard("體脂率", v.body_fat, "%", fatFail, g === "M" || g === "男" ? "參考 10～20%" : (g === "F" || g === "女" ? "參考 23～36.9%" : ""))}
            ${vitalCard("血壓", (v.systolic != null && v.diastolic != null) ? (v.systolic + "/" + v.diastolic) : "-", "mmHg", bpFail, "標準 100-120/60-80")}
            ${vitalCard("脈搏", v.pulse, "bpm", false, "標準 60～100")}
            ${vitalCard("BMI", v.bmi, "", bmiFail, "標準 18.5～24")}
          </div>
          <div class="bg-light rounded p-2 small" style="white-space:pre-line">${a.message || ""}</div>
          ${a.handle_note ? `<div class="small text-success mt-2">處理備註：${a.handle_note}</div>` : ""}
          ${renderInterventionPlan(a.intervention_plan)}
        </div>
      </div>`;
    }).join("");
  } catch (e) {
    box.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
  }
}


function renderInterventionPlan(plan) {
  if (!plan) return "";
  const immediate = (plan.immediate || []).map((t) => `<li>${t}</li>`).join("");
  const src = plan.equipment_source === "custom"
    ? `<span class="badge bg-success ms-1">個案客製</span>`
    : `<span class="badge bg-secondary ms-1">系統自動</span>`;
  const equipment = (plan.equipment || []).map((eq) => `
    <div class="border rounded p-2 mb-2 bg-white">
      <div class="fw-semibold text-primary"><i class="bi bi-bicycle me-1"></i>${eq.name || ""}</div>
      <div class="small mt-1"><span class="text-muted">為什麼：</span>${eq.why || ""}</div>
      <div class="small"><span class="text-muted">怎麼用：</span>${eq.how || ""}</div>
      <div class="small text-danger"><span class="text-muted">注意：</span>${eq.caution || ""}</div>
    </div>
  `).join("");
  const protocol = (plan.protocol || []).map((t) => `<li>${t}</li>`).join("");
  const care = (plan.care || []).map((t) => `<li>${t}</li>`).join("");
  return `
    <div class="mt-3 p-3 rounded border border-success-subtle" style="background:#f0fdf4">
      <div class="fw-bold text-success mb-1"><i class="bi bi-clipboard2-pulse me-1"></i>${plan.title || "應對方案"}${src}</div>
      <div class="small text-muted mb-2">${plan.brand_note || ""}</div>
      <div class="small fw-semibold">立即處置</div>
      <ul class="small mb-2">${immediate}</ul>
      <div class="small fw-semibold">運動輔具建議 ${src}</div>
      ${equipment || '<div class="small text-muted">尚無輔具建議</div>'}
      <div class="small fw-semibold mt-2">訓練原則</div>
      <ul class="small mb-2">${protocol}</ul>
      <div class="small fw-semibold">關懷追蹤</div>
      <ul class="small mb-0">${care}</ul>
    </div>
  `;
}

function vitalCard(label, value, unit, fail, hint) {
  const shown = (value === undefined || value === null || value === "") ? "-" : value;
  const cls = fail ? "metric-card fail" : "metric-card";
  const badge = fail
    ? `<span class="badge bg-danger ms-1" style="font-size:10px">未達標</span>`
    : (value !== undefined && value !== null && value !== "" ? `<span class="badge bg-success ms-1" style="font-size:10px">達標</span>` : "");
  const hintHtml = hint ? `<div class="small text-muted mt-1">${hint}</div>` : "";
  return `<div class="col-6 col-md-3"><div class="${cls}" style="min-height:88px">
    <div class="text-muted small d-flex align-items-center flex-wrap">${label}${badge}</div>
    <div class="fw-semibold ${fail ? "text-danger" : ""}">${shown} <span class="small text-muted">${unit || ""}</span></div>
    ${hintHtml}
  </div></div>`;
}

async function handleAlert(id) {
  if (!id) return;
  if (!confirm("確定將此通報標記為「已關懷」？")) return;
  const note = "已關懷個案並紀錄";

  const btn = document.querySelector(`button[data-alert-id="${id}"]`)
    || document.querySelector(`button[onclick="handleAlert(${id})"]`);
  const card = btn ? btn.closest(".card") : null;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = "處理中...";
  }
  if (card) card.style.opacity = "0.6";

  try {
    await api(`/api/alerts/${id}/handle?note=${encodeURIComponent(note)}`, { method: "POST" });
    alert("已標記為已關懷");
    try {
      await loadAlerts();
    } catch (e2) {
      // 重新載入失敗仍算處理成功
      console.warn(e2);
    }
  } catch (e) {
    alert("關懷標記失敗：" + (e.message || e));
    if (card) card.style.opacity = "1";
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = "標記已關懷";
    }
  }
}


async function pushAlertLine(id) {
  if (!id) return;
  try {
    const result = await api(`/api/alerts/${id}/line`, { method: "POST", body: "{}" });
    if (result && result.ok) {
      alert("已傳送到 LINE");
    } else {
      const reason = (result && (result.reason || result.error)) || (result && result.results && JSON.stringify(result.results)) || "未知原因";
      alert("LINE 傳送失敗：\n" + reason);
    }
    if (typeof loadAlerts === "function") loadAlerts();
  } catch (e) {
    alert("LINE 傳送失敗：" + (e.message || e));
  }
}

async function batchHandleSelected() {
  const ids = [...document.querySelectorAll(".alert-check:checked")].map((el) => parseInt(el.value, 10));
  if (!ids.length) {
    alert("請先勾選要處理的通報");
    return;
  }
  const note = prompt("批次處理說明：", "批次標記已關懷") || "批次標記已關懷";

  // 樂觀更新
  document.querySelectorAll(".alert-check:checked").forEach((cb) => {
    const card = cb.closest(".card");
    if (card) card.style.opacity = "0.5";
  });

  try {
    const r = await api("/api/alerts/batch-handle", {
      method: "POST",
      body: JSON.stringify({ ids, note }),
    });
    alert(`已處理 ${r.handled} 筆`);
    await loadAlerts();
  } catch (e) {
    alert(e.message);
    document.querySelectorAll(".alert-check:checked").forEach((cb) => {
      const card = cb.closest(".card");
      if (card) card.style.opacity = "1";
    });
  }
}
function showCreateUser() {
  alert("已關閉自行新增帳號。如需開通帳號請聯絡系統管理員。");
}

async function loadUsers() {
  try {
    const users = await api("/api/users");
    document.getElementById("usersBody").innerHTML = users.map((u) => `
      <tr>
        <td>${u.username}</td>
        <td>${u.display_name}</td>
        <td>${u.role}</td>
        <td>${u.is_active ? '<span class="badge bg-success">啟用</span>' : '<span class="badge bg-secondary">停用</span>'}</td>
        <td>
          <button class="btn btn-sm btn-outline-secondary" onclick="toggleUser(${u.id}, ${u.is_active})">${u.is_active ? "停用" : "啟用"}</button>
          <button class="btn btn-sm btn-outline-primary" onclick="resetUserPwd(${u.id}, '${u.username}')">重設密碼</button>
        </td>
      </tr>
    `).join("");
  } catch (e) {
    document.getElementById("usersBody").innerHTML = `<tr><td colspan="5">${e.message}</td></tr>`;
  }
}

async function createUser() {
  alert("已關閉自行新增帳號。如需開通帳號請聯絡系統管理員。");
}

async function toggleUser(id, active) {
  try {
    await api(`/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !active }),
    });
    loadUsers();
  } catch (e) {
    alert(e.message);
  }
}

async function resetUserPwd(id, username) {
  const pwd = prompt(`重設 ${username} 的密碼：`);
  if (!pwd) return;
  try {
    await api(`/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ password: pwd }),
    });
    alert("密碼已更新");
  } catch (e) {
    alert(e.message);
  }
}

async function loadThresholds() {
  try {
    const t = await api("/api/settings/thresholds");
    const fields = [
      ["grip_male", "男性握力下限 (kg)"],
      ["grip_female", "女性握力下限 (kg)"],
      ["smi_male", "男性 SMI 下限"],
      ["smi_female", "女性 SMI 下限"],
      ["chair_stand", "五次坐站上限 (秒)"],
      ["walking_time", "走路時間上限 (秒)"],
      ["systolic_high", "收縮壓偏高 (mmHg)"],
      ["diastolic_high", "舒張壓偏高 (mmHg)"],
    ];
    document.getElementById("thresholdForm").innerHTML = fields.map(([k, label]) => `
      <div class="col-md-6">
        <label class="form-label small">${label}</label>
        <input type="number" step="0.1" class="form-control form-control-sm" id="th_${k}" value="${t[k]}" />
      </div>
    `).join("");
  } catch (e) {
    document.getElementById("thresholdMsg").innerHTML = `<div class="text-danger">${e.message}</div>`;
  }
}

async function saveThresholds() {
  const keys = ["grip_male", "grip_female", "smi_male", "smi_female", "chair_stand", "walking_time", "systolic_high", "diastolic_high"];
  const body = {};
  keys.forEach((k) => {
    body[k] = parseFloat(document.getElementById("th_" + k).value);
  });
  try {
    await api("/api/settings/thresholds", { method: "PUT", body: JSON.stringify(body) });
    document.getElementById("thresholdMsg").innerHTML = '<div class="text-success">已儲存</div>';
  } catch (e) {
    document.getElementById("thresholdMsg").innerHTML = `<div class="text-danger">${e.message}</div>`;
  }
}

let _eqItems = [];

function _eqCardHtml(it, idx) {
  const triggers = (it.triggers || []).join(",");
  return `
    <div class="border rounded p-3 bg-white" data-eq-idx="${idx}">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <strong class="text-primary">#${idx + 1}</strong>
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeEquipmentRow(${idx})">刪除</button>
      </div>
      <div class="row g-2">
        <div class="col-md-4">
          <label class="form-label small">名稱</label>
          <input class="form-control form-control-sm eq-name" value="${(it.name || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="col-md-4">
          <label class="form-label small">觸發條件（逗號分隔）</label>
          <input class="form-control form-control-sm eq-triggers" value="${triggers.replace(/"/g, "&quot;")}" placeholder="grip,chair,stage">
        </div>
        <div class="col-md-4">
          <label class="form-label small">ID（選填）</label>
          <input class="form-control form-control-sm eq-id" value="${(it.id || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="col-12">
          <label class="form-label small">為什麼</label>
          <textarea class="form-control form-control-sm eq-why" rows="2">${it.why || ""}</textarea>
        </div>
        <div class="col-12">
          <label class="form-label small">怎麼用</label>
          <textarea class="form-control form-control-sm eq-how" rows="2">${it.how || ""}</textarea>
        </div>
        <div class="col-12">
          <label class="form-label small">注意</label>
          <textarea class="form-control form-control-sm eq-caution" rows="2">${it.caution || ""}</textarea>
        </div>
      </div>
    </div>`;
}

function renderEquipmentEditor() {
  const box = document.getElementById("equipmentEditor");
  if (!box) return;
  box.innerHTML = _eqItems.map((it, i) => _eqCardHtml(it, i)).join("") ||
    '<div class="text-muted">尚無項目，請按「新增一筆」</div>';
}

async function loadEquipment() {
  const msg = document.getElementById("equipmentMsg");
  try {
    const data = await api("/api/settings/equipment");
    _eqItems = data.items || [];
    renderEquipmentEditor();
    if (msg) msg.textContent = "";
  } catch (e) {
    if (msg) msg.innerHTML = `<span class="text-danger">${e.message}</span>`;
  }
}

function _collectEquipmentFromDom() {
  const cards = document.querySelectorAll("#equipmentEditor [data-eq-idx]");
  const items = [];
  cards.forEach((card) => {
    const name = card.querySelector(".eq-name")?.value?.trim() || "";
    if (!name) return;
    const triggersRaw = card.querySelector(".eq-triggers")?.value || "";
    const triggers = triggersRaw.split(",").map((s) => s.trim()).filter(Boolean);
    items.push({
      id: card.querySelector(".eq-id")?.value?.trim() || `eq_${items.length + 1}`,
      name,
      why: card.querySelector(".eq-why")?.value || "",
      how: card.querySelector(".eq-how")?.value || "",
      caution: card.querySelector(".eq-caution")?.value || "",
      triggers: triggers.length ? triggers : ["always_abnormal"],
    });
  });
  return items;
}

function addEquipmentRow() {
  _eqItems = _collectEquipmentFromDom();
  _eqItems.push({
    id: `eq_${Date.now()}`,
    name: "新輔具",
    why: "",
    how: "",
    caution: "",
    triggers: ["always_abnormal"],
  });
  renderEquipmentEditor();
}

function removeEquipmentRow(idx) {
  _eqItems = _collectEquipmentFromDom();
  _eqItems.splice(idx, 1);
  renderEquipmentEditor();
}

async function saveEquipment() {
  const msg = document.getElementById("equipmentMsg");
  const items = _collectEquipmentFromDom();
  if (!items.length) {
    if (msg) msg.innerHTML = '<span class="text-danger">請至少保留一筆</span>';
    return;
  }
  try {
    const data = await api("/api/settings/equipment", {
      method: "PUT",
      body: JSON.stringify({ items }),
    });
    _eqItems = data.items || items;
    renderEquipmentEditor();
    if (msg) msg.innerHTML = '<span class="text-success">已儲存，異常通報會套用最新內容</span>';
  } catch (e) {
    if (msg) msg.innerHTML = `<span class="text-danger">${e.message}</span>`;
  }
}

async function resetEquipment() {
  if (!confirm("確定還原為系統預設輔具建議？")) return;
  const msg = document.getElementById("equipmentMsg");
  try {
    const data = await api("/api/settings/equipment/reset", { method: "POST", body: "{}" });
    _eqItems = data.items || [];
    renderEquipmentEditor();
    if (msg) msg.innerHTML = '<span class="text-success">已還原預設</span>';
  } catch (e) {
    if (msg) msg.innerHTML = `<span class="text-danger">${e.message}</span>`;
  }
}

async function loadAudit() {
  const q = document.getElementById("auditQ").value.trim();
  let url = "/api/audit-logs?page_size=100";
  if (q) url += `&q=${encodeURIComponent(q)}`;
  try {
    const data = await api(url);
    document.getElementById("auditBody").innerHTML = (data.items || []).map((a) => {
      const time = a.created_at || "-";
      const action = a.action_zh || a.action || "-";
      const detail = a.details_zh || a.details || "";
      return `<tr>
        <td class="small">${time}</td>
        <td>${a.operator || "-"}</td>
        <td>${action}</td>
        <td class="small">${detail}</td>
      </tr>`;
    }).join("") || '<tr><td colspan="4">無資料</td></tr>';
  } catch (e) {
    document.getElementById("auditBody").innerHTML = `<tr><td colspan="4">${e.message}</td></tr>`;
  }
}

async function loadIssueCount() {
  if (!isAdmin()) return;
  try {
    const data = await api("/api/admin/issues?status=open&page_size=1");
    const n = data.total || 0;
    const badge = document.getElementById("issueBadge");
    if (badge) {
      badge.style.display = n > 0 ? "" : "none";
      badge.textContent = n > 99 ? "99+" : String(n);
    }
  } catch (_) { /* ignore */ }
}

async function loadIssues() {
  const box = document.getElementById("issuesList");
  const sum = document.getElementById("selfHealSummary");
  if (!box) return;
  box.innerHTML = '<div class="text-muted">載入中...</div>';
  try {
    // 狀態 + 必要時自動每日健檢
    const st = await api("/api/admin/self-heal/status");
    if (sum) {
      const last = st.last || {};
      const counts = last.counts || {};
      let html = `上次健檢：<strong>${last.ran_at || "尚未執行"}</strong>`;
      if (st.auto_ran_now) html += `　<span class="text-success">（剛剛已自動執行每日健檢）</span>`;
      html += `<br>自動排除項目：${counts.auto_fixed_n ?? "-"}　待處理：<strong class="text-danger">${st.open_issues ?? 0}</strong>`;
      if (counts.duplicates_deleted) html += `　重複已刪：${counts.duplicates_deleted}`;
      if (counts.bmi_fixed) html += `　BMI 補算：${counts.bmi_fixed}`;
      if (counts.stage_fixed) html += `　分期重算：${counts.stage_fixed}`;
      sum.innerHTML = html;
    }
    const status = document.getElementById("issueStatus")?.value || "open";
    const data = await api(`/api/admin/issues?status=${encodeURIComponent(status)}&page_size=100`);
    loadIssueCount();
    if (!data.items || !data.items.length) {
      box.innerHTML = '<div class="alert alert-success mb-0">目前沒有此狀態的問題。</div>';
      return;
    }
    box.innerHTML = data.items.map((it) => {
      const sev = it.severity === "error" ? "danger" : it.severity === "info" ? "info" : "warning";
      const actions = it.status === "open"
        ? `<div class="d-flex gap-2 mt-2">
            <button class="btn btn-sm btn-success" onclick="resolveIssue(${it.id},'fixed')">標記已排除</button>
            <button class="btn btn-sm btn-outline-secondary" onclick="resolveIssue(${it.id},'ignored')">忽略</button>
          </div>`
        : `<div class="small text-muted mt-1">狀態：${it.status}${it.resolved_by ? " · by " + it.resolved_by : ""}${it.resolve_note ? " · " + it.resolve_note : ""}</div>`;
      return `<div class="card border-${sev}">
        <div class="card-body py-2">
          <div class="d-flex justify-content-between gap-2 flex-wrap">
            <div>
              <span class="badge bg-${sev} me-1">${it.severity || "warning"}</span>
              <span class="badge bg-light text-dark border me-1">${it.issue_type || ""}</span>
              <strong>${it.title || ""}</strong>
              <div class="small text-muted">${it.created_at ? it.created_at.replace("T", " ").slice(0, 19) : ""}${it.related_id ? " · 關聯 " + it.related_id : ""}</div>
            </div>
            ${it.auto_fixed ? '<span class="badge bg-success align-self-start">已自動排除</span>' : ""}
          </div>
          ${it.detail ? `<div class="small mt-1" style="white-space:pre-wrap">${it.detail}</div>` : ""}
          ${actions}
        </div>
      </div>`;
    }).join("");
  } catch (e) {
    box.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
  }
}

async function runSelfHealNow() {
  const sum = document.getElementById("selfHealSummary");
  if (sum) sum.innerHTML = "健檢執行中…";
  try {
    const result = await api("/api/admin/self-heal", { method: "POST", body: "{}" });
    await loadIssues();
    if (sum && result) {
      const c = result.counts || {};
      sum.innerHTML = `手動健檢完成（${result.ran_at || ""}）。自動排除 ${c.auto_fixed_n ?? 0} 類，待處理 ${c.open_issues ?? 0} 筆。`;
    }
  } catch (e) {
    if (sum) sum.innerHTML = `<span class="text-danger">${e.message}</span>`;
  }
}

async function resolveIssue(id, action) {
  const note = action === "ignored" ? (prompt("忽略原因（可留空）：", "") ?? null) : (prompt("處理說明（可留空）：", "已確認排除") ?? null);
  if (note === null) return;
  try {
    await api(`/api/admin/issues/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ action, note }),
    });
    loadIssues();
  } catch (e) {
    alert(e.message);
  }
}

(async function init() {
  if (token) {
    try {
      currentUser = await api("/api/auth/me");
      enterApp();
      return;
    } catch {
      doLogout();
    }
  }
})();

document.getElementById("loginPassword")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") doLogin();
});

async function submitFeedback() {
  const catEl = document.querySelector('input[name="fbCat"]:checked');
  const category = catEl ? catEl.value : "suggestion";
  const title = (document.getElementById("fbTitle")?.value || "").trim();
  const content = (document.getElementById("fbContent")?.value || "").trim();
  const contact = (document.getElementById("fbContact")?.value || "").trim();
  const statusEl = document.getElementById("fbStatus");
  const btn = document.getElementById("fbSubmitBtn");
  if (!content || content.length < 3) {
    if (statusEl) statusEl.textContent = "請至少填寫 3 個字的內容";
    return;
  }
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = "傳送中…";
  try {
    const res = await api("/api/feedback", {
      method: "POST",
      body: JSON.stringify({
        category,
        title: title || null,
        content,
        contact: contact || null,
        page_url: location.href,
      }),
    });
    if (statusEl) {
      statusEl.textContent = res.message || "已送出";
      statusEl.className = res.line_sent ? "small text-success" : "small text-warning";
    }
    if (document.getElementById("fbContent")) document.getElementById("fbContent").value = "";
    if (document.getElementById("fbTitle")) document.getElementById("fbTitle").value = "";
  } catch (e) {
    if (statusEl) {
      statusEl.textContent = e.message || "送出失敗";
      statusEl.className = "small text-danger";
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}


async function optimizeDb(full) {
  if (!confirm(full ? "執行完整整理（含 VACUUM）？過程可能稍慢。" : "執行資料庫輕量整理？")) return;
  try {
    const r = await api("/api/system/optimize-db?full=" + (full ? "true" : "false"), { method: "POST" });
    alert("整理完成\n" + JSON.stringify(r, null, 2));
    if (typeof loadIssues === "function") loadIssues();
  } catch (e) {
    alert("整理失敗：" + (e.message || e));
  }
}

/* ========== 花博回饋：手機選單 / 語音輸入 / 常用功能 ========== */

function toggleSidebar(force) {
  const side = document.getElementById("appSidebar") || document.querySelector(".sidebar");
  const back = document.getElementById("sidebarBackdrop");
  if (!side) return;
  const open = force === true ? true : force === false ? false : !side.classList.contains("open");
  side.classList.toggle("open", open);
  if (back) back.classList.toggle("show", open);
}

const SHORTCUT_DEFS = [
  { id: "dashboard", label: "儀表板", icon: "bi-speedometer2" },
  { id: "cases", label: "個案總覽", icon: "bi-people" },
  { id: "records", label: "檢測紀錄", icon: "bi-table" },
  { id: "alerts", label: "異常通報", icon: "bi-bell" },
  { id: "exercises", label: "運動輔具", icon: "bi-bicycle" },
  { id: "progress", label: "後測區", icon: "bi-graph-up-arrow" },
  { id: "import", label: "匯入資料", icon: "bi-cloud-upload" },
  { id: "settings", label: "門檻設定", icon: "bi-sliders" },
  { id: "audit", label: "操作日誌", icon: "bi-journal-text" },
  { id: "issues", label: "系統健檢", icon: "bi-shield-check" },
];

function shortcutStorageKey() {
  const u = (currentUser && currentUser.username) || "guest";
  return "babymomo_shortcuts_" + u;
}

function getSavedShortcuts() {
  try {
    const raw = localStorage.getItem(shortcutStorageKey());
    if (!raw) return ["records", "alerts", "cases"];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : ["records", "alerts", "cases"];
  } catch {
    return ["records", "alerts", "cases"];
  }
}

function renderShortcuts() {
  const box = document.getElementById("myShortcuts");
  if (!box) return;
  const ids = getSavedShortcuts();
  if (!ids.length) {
    box.innerHTML = '<span class="text-muted small">尚未設定，請按右上角「設定」</span>';
    return;
  }
  box.innerHTML = ids.map((id) => {
    const d = SHORTCUT_DEFS.find((x) => x.id === id);
    if (!d) return "";
    return `<button type="button" class="shortcut-chip" onclick="showView('${d.id}')"><i class="bi ${d.icon} me-1"></i>${d.label}</button>`;
  }).join("");
}

function toggleShortcutEditor() {
  const ed = document.getElementById("shortcutEditor");
  if (!ed) return;
  const show = ed.style.display === "none" || !ed.style.display;
  ed.style.display = show ? "block" : "none";
  if (show) {
    const saved = new Set(getSavedShortcuts());
    const choices = document.getElementById("shortcutChoices");
    if (choices) {
      choices.innerHTML = SHORTCUT_DEFS.map((d) => `
        <label class="form-check form-check-inline small">
          <input class="form-check-input shortcut-check" type="checkbox" value="${d.id}" ${saved.has(d.id) ? "checked" : ""} />
          ${d.label}
        </label>`).join("");
    }
  }
}

function saveShortcuts() {
  const ids = [...document.querySelectorAll(".shortcut-check:checked")].map((el) => el.value);
  localStorage.setItem(shortcutStorageKey(), JSON.stringify(ids));
  renderShortcuts();
  const ed = document.getElementById("shortcutEditor");
  if (ed) ed.style.display = "none";
  alert("常用功能已儲存");
}

let _voiceRec = null;
function startVoiceInput(inputId) {
  const input = document.getElementById(inputId);
  if (!input) {
    alert("找不到輸入欄位");
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    alert("此瀏覽器不支援語音輸入。請用 Chrome / Edge，並允許麥克風權限。");
    return;
  }
  // 再次點擊可停止
  if (_voiceRec) {
    try { _voiceRec.stop(); } catch (e) {}
    _voiceRec = null;
    document.querySelectorAll(".voice-btn").forEach((b) => b.classList.remove("recording"));
    return;
  }
  const rec = new SR();
  _voiceRec = rec;
  rec.lang = "zh-TW";
  rec.continuous = false;
  rec.interimResults = true;
  document.querySelectorAll(".voice-btn").forEach((b) => b.classList.add("recording"));
  let finalText = input.value || "";
  rec.onresult = (ev) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) finalText = (finalText ? finalText + " " : "") + t;
      else interim += t;
    }
    input.value = (finalText + (interim ? " " + interim : "")).trim();
  };
  rec.onerror = (ev) => {
    document.querySelectorAll(".voice-btn").forEach((b) => b.classList.remove("recording"));
    _voiceRec = null;
    if (ev.error !== "aborted") alert("語音辨識失敗：" + (ev.error || "未知"));
  };
  rec.onend = () => {
    document.querySelectorAll(".voice-btn").forEach((b) => b.classList.remove("recording"));
    _voiceRec = null;
  };
  try {
    rec.start();
  } catch (e) {
    alert("無法啟動麥克風：" + (e.message || e));
    document.querySelectorAll(".voice-btn").forEach((b) => b.classList.remove("recording"));
    _voiceRec = null;
  }
}

/* ========== 單筆編輯檢測紀錄 ========== */
async function openEditMeasurement(id) {
  try {
    const r = await api(`/api/measurements/${id}`);
    document.getElementById("emId").value = r.id;
    document.getElementById("emIdCard").value = r.id_card || "";
    document.getElementById("emName").value = r.user_name || "";
    document.getElementById("emGender").value = r.gender === "M" ? "M" : "F";
    document.getElementById("emAge").value = r.age != null ? r.age : "";
    document.getElementById("emHeight").value = r.height != null ? r.height : "";
    document.getElementById("emWeight").value = r.weight != null ? r.weight : "";
    document.getElementById("emBodyFat").value = r.body_fat != null ? r.body_fat : "";
    document.getElementById("emSmi").value = r.smi != null ? r.smi : "";
    document.getElementById("emGrip").value = r.grip_strength != null ? r.grip_strength : "";
    document.getElementById("emChair").value = r.chair_stand_time != null ? r.chair_stand_time : "";
    document.getElementById("emWalk").value = r.walking_time != null ? r.walking_time : "";
    document.getElementById("emSys").value = r.systolic != null ? r.systolic : "";
    document.getElementById("emDia").value = r.diastolic != null ? r.diastolic : "";
    document.getElementById("emPulse").value = r.pulse != null ? r.pulse : "";
    const msg = document.getElementById("emMsg");
    if (msg) { msg.textContent = ""; msg.className = "small mt-1"; }
    const el = document.getElementById("editMeasModal");
    if (window.bootstrap && el) {
      bootstrap.Modal.getOrCreateInstance(el).show();
    } else if (el) {
      el.style.display = "block";
      el.classList.add("show");
    }
  } catch (e) {
    alert("無法載入紀錄：" + (e.message || e));
  }
}

async function saveMeasurementEdit() {
  const id = document.getElementById("emId").value;
  const msg = document.getElementById("emMsg");
  const body = {
    user_name: document.getElementById("emName").value,
    gender: document.getElementById("emGender").value,
    age: document.getElementById("emAge").value,
    height: document.getElementById("emHeight").value,
    weight: document.getElementById("emWeight").value,
    body_fat: document.getElementById("emBodyFat").value,
    smi: document.getElementById("emSmi").value,
    grip_strength: document.getElementById("emGrip").value,
    chair_stand_time: document.getElementById("emChair").value,
    walking_time: document.getElementById("emWalk").value,
    systolic: document.getElementById("emSys").value,
    diastolic: document.getElementById("emDia").value,
    pulse: document.getElementById("emPulse").value,
  };
  try {
    await api(`/api/measurements/${id}`, { method: "PUT", body: JSON.stringify(body) });
    if (msg) {
      msg.className = "small mt-1 text-success";
      msg.textContent = "已儲存，BMI 與分期已重算。";
    }
    const el = document.getElementById("editMeasModal");
    if (window.bootstrap && el) bootstrap.Modal.getOrCreateInstance(el).hide();
    loadRecords();
    // 若正在看該個案，重新整理個案面板
    if (typeof currentCaseId !== "undefined" && currentCaseId && typeof openCase === "function") {
      try { openCase(currentCaseId); } catch (e) {}
    }
  } catch (e) {
    if (msg) {
      msg.className = "small mt-1 text-danger";
      msg.textContent = e.message || "儲存失敗";
    } else {
      alert(e.message || "儲存失敗");
    }
  }
}
