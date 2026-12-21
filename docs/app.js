(() => {
  const cfg = window.KARTMANDOO_CONFIG;
  const STORE_KEY = "kartmandoo.donation";
  const $ = (id) => document.getElementById(id);
  const won = (n) => Number(n).toLocaleString("ko-KR") + "원";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DEMO = !cfg.functionsUrl || cfg.functionsUrl.includes("YOUR-PROJECT-REF");
  const tiersDesc = [...cfg.tiers].sort((a, b) => b.amount - a.amount);
  const tierOf = (amt) => tiersDesc.find((t) => amt >= t.amount);
  // 미리보기 모드에서는 계좌번호가 비어 있어도 흐름을 볼 수 있게 예시 번호를 쓴다.
  const account = cfg.accountNumber || (DEMO ? "1000-0000-0000 (예시)" : "");
  // 축하 이펙트(celebrate.js, 모듈이라 이 파일보다 늦게 뜬다). 아직 안 떴으면 줄 세워 두면 뜰 때 튼다.
  const celebrate = (ev) => (window.KartFx ? window.KartFx.celebrate(ev) : (window.__kartFxQueue = window.__kartFxQueue || []).push(ev));

  /* ---------- 서버 호출 ---------- */
  async function realApi(body) {
    const res = await fetch(`${cfg.functionsUrl}/donation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
    return data;
  }

  // 미리보기 모드: 서버 없이 화면만 확인한다. 데이터는 이 탭의 메모리에만 있고, 송금 완료를 누르면 몇 초 뒤 확인된 것처럼 넘어간다.
  const demo = { donations: [], messages: [], pending: new Map(), n: 0 };
  async function demoApi(body) {
    const now = new Date().toISOString();
    if (body.action === "create") {
      const d = { id: "demo-" + ++demo.n, donor_name: body.name, amount: body.amount, anonymous: !!body.anonymous, checks: 0 };
      demo.pending.set(d.id, d);
      return { id: d.id, donor_name: d.donor_name, amount: d.amount };
    }
    if (body.action === "check") {
      const d = demo.pending.get(body.id);
      if (!d) return { status: "confirmed" };
      if (++d.checks < 2) return { status: "pending" };
      demo.pending.delete(d.id);
      demo.donations.unshift({ id: d.id, name: d.anonymous ? null : d.donor_name, amount: d.amount, at: now });
      return { status: "confirmed" };
    }
    if (body.action === "post_message") {
      demo.messages.unshift({ id: "m" + ++demo.n, name: body.name, text: body.text, at: now });
      return { ok: true };
    }
    return { donations: demo.donations, messages: demo.messages };
  }
  const api = DEMO ? demoApi : realApi;
  if (DEMO) $("demo").hidden = false;

  /* ---------- 고정 내용 ---------- */
  $("goalText").textContent = won(cfg.goal);
  $("contact").textContent = cfg.contact;
  $("tierList").innerHTML = cfg.tiers.map((t) => `<div class="rw ${t.big ? "big" : ""}"><span class="rw-key num">${won(t.amount)}</span><span class="rw-val">${esc(t.label)}</span><span class="rw-time num">${t.minutes}분</span></div>`).join("");
  $("rankRewardList").innerHTML = cfg.rankRewards.map((r) => `<div class="rw"><span class="rw-key">${esc(r.rank)}</span><span class="rw-val">${esc(r.reward)}</span>${r.reward ? "" : '<span class="chip gray">추후 공개</span>'}</div>`).join("");
  $("members").innerHTML = cfg.members.map((n) => `<span class="member ${n === cfg.leader ? "lead" : ""}">${esc(n)}${n === cfg.leader ? "<small>팀장</small>" : ""}</span>`).join("");
  $("infoList").innerHTML = cfg.info.map(([k, v]) => `<li><span>${esc(k)}</span><span>${esc(v)}</span></li>`).join("");

  const stepEls = [...document.querySelectorAll("#steps li")];
  let stepIdx = 0, stepTimer = 0;
  const setStep = (i) => { stepIdx = i; stepEls.forEach((li, j) => li.classList.toggle("on", j === i)); };
  const autoStep = () => { clearInterval(stepTimer); stepTimer = setInterval(() => setStep((stepIdx + 1) % stepEls.length), 4200); };
  stepEls.forEach((li, i) => li.addEventListener("click", () => { setStep(i); autoStep(); }));
  autoStep();

  /* ---------- 후원 신청 → 송금 → 확인 ---------- */
  let current = null; // { id, donor_name, amount }
  let pollTimer = 0;
  const show = (step) => { for (const s of ["form", "transfer", "checking", "done"]) $(`step-${s}`).hidden = s !== step; };
  const save = () => {
    try {
      if (current) localStorage.setItem(STORE_KEY, JSON.stringify(current));
      else localStorage.removeItem(STORE_KEY);
    } catch { /* 저장이 막힌 브라우저에서는 새로고침 이어하기만 안 된다 */ }
  };
  const fail = (msg) => { $("dErr").textContent = msg; };

  if (!account) {
    $("dBtn").disabled = true;
    $("dBtn").textContent = "계좌번호 곧 공개";
  }

  for (const p of cfg.presets) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = won(p);
    b.addEventListener("click", () => { $("dAmount").value = Number(p).toLocaleString("ko-KR"); });
    $("presets").appendChild(b);
  }
  $("dAmount").addEventListener("input", (e) => {
    const digits = e.target.value.replace(/[^0-9]/g, "");
    e.target.value = digits ? Number(digits).toLocaleString("ko-KR") : "";
  });

  function renderTransfer() {
    $("bankName").textContent = `${cfg.bank} · 받는 사람 ${cfg.accountHolder}`;
    $("acctNo").textContent = account;
    $("tAmount").textContent = won(current.amount);
    $("tName").textContent = current.donor_name;
    show("transfer");
  }

  $("dForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("dName").value.trim();
    const amount = Number($("dAmount").value.replace(/[^0-9]/g, ""));
    if (!name) return fail("이름을 적어 주세요.");
    if (!amount || amount < cfg.minAmount || amount > cfg.maxAmount) return fail(`금액은 ${won(cfg.minAmount)} 이상 ${won(cfg.maxAmount)} 이하로 적어 주세요.`);
    fail("");
    $("dBtn").disabled = true;
    try {
      current = await api({ action: "create", name, amount, anonymous: $("dAnon").checked });
      save();
      renderTransfer();
    } catch (err) {
      fail(err.message);
    } finally {
      $("dBtn").disabled = false;
    }
  });

  $("copyBtn").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(account.replace(/[^0-9]/g, "")); toast("계좌번호를 복사했어요"); }
    catch { toast("복사가 안 되면 번호를 보고 입력해 주세요"); }
  });

  function startChecking() {
    clearTimeout(pollTimer);
    show("checking");
    $("spin").hidden = false;
    $("waitBtns").hidden = true;
    $("waitTitle").textContent = "입금을 확인하고 있어요";
    $("waitMsg").textContent = "보통 1분 안에 확인돼요. 이 화면을 닫지 말아 주세요.";
    const deadline = Date.now() + cfg.pollSeconds * 1000;
    const tick = async () => {
      try {
        const { status } = await api({ action: "check", id: current.id });
        if (status === "confirmed") {
          celebrate({ id: current.id, name: current.donor_name, amount: current.amount, mine: true });
          $("doneName").textContent = current.donor_name;
          $("doneAmt").textContent = won(current.amount);
          current = null; save(); // 완료된 신청은 새로고침해도 다시 띄우지 않는다
          show("done");
          loadFeed();
          return;
        }
      } catch (err) {
        $("waitMsg").textContent = `확인 중 오류가 났어요(${err.message}). 다시 시도하고 있어요.`;
      }
      if (Date.now() < deadline) {
        pollTimer = setTimeout(tick, 3000);
      } else {
        $("spin").hidden = true;
        $("waitBtns").hidden = false;
        $("waitTitle").textContent = "아직 입금이 확인되지 않았어요";
        $("waitMsg").textContent = `송금했다면 잠시 뒤 다시 확인을 눌러 주세요. 같은 금액을 같은 때에 보낸 분이 있으면 직접 확인하느라 늦어질 수 있어요. 문의: Teams ${cfg.contact}`;
      }
    };
    tick();
  }
  $("sentBtn").addEventListener("click", startChecking);
  $("recheckBtn").addEventListener("click", startChecking);
  $("backBtn").addEventListener("click", () => { clearTimeout(pollTimer); renderTransfer(); });
  const reset = () => { clearTimeout(pollTimer); current = null; save(); $("dForm").reset(); show("form"); };
  $("restartBtn").addEventListener("click", reset);
  $("againBtn").addEventListener("click", reset);

  // 새로고침해도 진행 중인 신청을 이어서 보여 준다.
  if (!DEMO) {
    try { current = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { current = null; }
  }
  if (current?.id && account) renderTransfer();
  else { current = null; show("form"); }

  /* ---------- 순위표 ---------- */
  let firstD = true, prevD = new Set(), prevTotal = 0;
  function renderDonations(list) {
    const total = list.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const p = Math.min(1, total / cfg.goal);
    $("raised").textContent = won(total);
    $("pct").textContent = Math.floor(total / cfg.goal * 100) + "%";
    $("cnt").textContent = list.length;
    $("fill").style.width = (p * 100) + "%";
    $("car").style.left = `clamp(23px, ${p * 100}%, calc(100% - 40px))`;
    $("remain").textContent = total >= cfg.goal ? "목표 달성! 고마워요" : `${won(cfg.goal - total)} 남았어요`;

    // 익명 후원은 서버가 이름을 주지 않는다(name: null). 한 건씩 따로 센다.
    const keyOf = (d) => (d.name == null ? "a:" + d.id : "n:" + d.name.trim());
    const m = new Map();
    for (const d of list) {
      const key = keyOf(d);
      const c = m.get(key) || { key, name: d.name == null ? "익명의 후원자" : d.name.trim(), amount: 0, count: 0, last: 0 };
      c.amount += Number(d.amount) || 0; c.count++; c.last = Math.max(c.last, Date.parse(d.at)); m.set(key, c);
    }
    const people = [...m.values()];
    $("ride").textContent = people.reduce((s, c) => s + Math.min(cfg.maxMinutes, tierOf(c.amount)?.minutes || 0), 0) + "분";
    const ranks = people.sort((a, b) => b.amount - a.amount || a.last - b.last).slice(0, 10);
    const stats = document.querySelector(".hero .stats");
    let garage = document.getElementById("supportGarage");
    if (stats && !garage) {
      garage = document.createElement("section");
      garage.id = "supportGarage";
      garage.setAttribute("aria-label", "후원으로 완성하는 가상 카트");
      garage.style.cssText = "margin-top:24px;padding:20px;border-radius:20px;background:#f3f8fb;text-align:left;color:#14212b";
      garage.innerHTML = `<div style="display:flex;justify-content:space-between;gap:16px;align-items:start"><div><strong style="font-size:20px">함께 만드는 가상 카트</strong><p style="margin:6px 0;color:#526674;font-size:13px">모금 비율을 표현한 그림이에요. 실제 제작 현황과는 달라요.</p></div><b id="garagePct" style="color:#0089a7;font-size:20px"></b></div><svg viewBox="0 0 360 150" role="img" aria-label="모금 비율에 따라 부품이 더해지는 가상 카트 그림" style="display:block;width:100%;max-width:480px;margin:8px auto"><path d="M20 130H340" stroke="#a5bac4" stroke-width="2" stroke-dasharray="5 7"/><g data-at="0.001"><path d="M55 112L85 91H235L285 112H310M85 91L110 114H268" fill="none" stroke="#0089a7" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g><g data-at="0.25"><circle cx="90" cy="116" r="20" fill="#172b35"/><circle cx="90" cy="116" r="8" fill="#c6d7de"/><circle cx="275" cy="116" r="20" fill="#172b35"/><circle cx="275" cy="116" r="8" fill="#c6d7de"/></g><g data-at="0.5"><path d="M126 88L119 49Q119 41 128 43L154 50L161 90Z" fill="#244b5b"/></g><g data-at="0.75"><path d="M177 91L199 67H245L281 91Z" fill="#b2e85f" stroke="#73a92e" stroke-width="3"/></g><g data-at="1"><path d="M188 88L205 53M193 49L218 59" fill="none" stroke="#172b35" stroke-width="6" stroke-linecap="round"/></g></svg><div style="font-size:12px;color:#526674;line-height:1.6">첫 후원 프레임 · 25% 바퀴 · 50% 좌석 · 75% 차체 · 100% 핸들</div><div style="margin-top:16px;border-top:1px solid #d5e4e9;padding-top:14px"><strong>함께 달리는 후원자 TOP 10</strong><div id="garageNames" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"></div></div>`;
      stats.after(garage);
    }
    if (garage) {
      garage.querySelector("#garagePct").textContent = Math.floor(p * 100) + "%";
      garage.querySelectorAll("[data-at]").forEach(part => part.setAttribute("opacity", (p >= Number(part.dataset.at) || (part.dataset.at === "0.001" && total > 0)) ? "1" : "0.16"));
      const names = garage.querySelector("#garageNames");
      names.replaceChildren();
      if (!ranks.length) names.textContent = "첫 후원자를 기다리고 있어요";
      ranks.forEach((r, i) => {
        const chip = document.createElement("span");
        chip.style.cssText = "background:white;border:1px solid #cfe1e7;border-radius:999px;padding:6px 12px;font-size:13px";
        chip.textContent = `${i + 1}. ${r.name}`;
        names.append(chip);
      });
    }
    
    const fresh = firstD ? [] : list.filter((d) => !prevD.has(d.id));
    const newKeys = new Set(fresh.map(keyOf));
    let rows = "";
    for (let i = 0; i < 10; i++) {
      const r = ranks[i];
      rows += r
        ? `<tr class="r${i + 1} ${newKeys.has(r.key) ? "hit" : ""}"><td><span class="rk">${i + 1}</span></td><td class="nm">${esc(r.name)}${r.count > 1 ? `<small>${r.count}회</small>` : ""}</td><td class="am num">${won(r.amount)}</td></tr>`
        : `<tr class="empty"><td><span class="rk">${i + 1}</span></td><td class="nm">-</td><td></td></tr>`;
    }
    $("rankBody").innerHTML = rows;
    // 다른 사람의 후원도 이 화면에서 터뜨린다. 오래된 것부터. 내 후원은 이미 터뜨렸으면 celebrate가 건너뛴다.
    for (const d of [...fresh].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) celebrate({ id: d.id, name: d.name, amount: d.amount });
    if (fresh.length) {
      const d = fresh[0];
      toast(`${d.name == null ? "익명의 후원자" : d.name}님이 ${won(d.amount)} 후원했어요`);
      if (prevTotal < cfg.goal && total >= cfg.goal) confetti();
    }
    prevD = new Set(list.map((d) => d.id)); prevTotal = total; firstD = false;
  }

  /* ---------- 응원 게시판 ---------- */
  // 글이 많아지면 페이지가 길어지지 않고 목록 안에서 스크롤된다(높이는 index.html의 #postList).
  let firstP = true, prevP = new Set(), lastSig = "";
  function renderPosts(list) {
    $("postCount").textContent = list.length;
    // 8초마다 다시 불러오므로, 바뀐 것이 없으면 그대로 둔다. 다시 그리면 읽던 위치가 흔들린다.
    const sig = list.map((d) => d.id).join(",") + "|" + Math.floor(Date.now() / 60000);
    if (sig === lastSig) return;
    lastSig = sig;
    const box = $("postList"), top = box.scrollTop;
    box.innerHTML = list.length ? list.map((d) => {
      const name = d.name?.trim() || "익명";
      return `<div class="post ${!firstP && !prevP.has(d.id) ? "new" : ""}"><div class="post-head"><b>${esc(name)}</b><span>${ago(Date.parse(d.at))}</span></div><p>${esc(d.text)}</p></div>`;
    }).join("") : '<div class="posts-empty">첫 응원 글을 남겨 주세요</div>';
    // 새 글이 올라왔을 때 맨 위를 보고 있었으면 그대로 맨 위, 아래를 읽고 있었으면 그 위치를 지킨다.
    box.scrollTop = top;
    prevP = new Set(list.map((d) => d.id)); firstP = false;
  }
  $("pText").addEventListener("input", (e) => { $("pCount").textContent = `${e.target.value.length} / 150`; });
  $("postForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("pText").value.trim(), name = $("pName").value.trim().slice(0, 12);
    if (!text) return toast("내용을 적어 주세요");
    $("pBtn").disabled = true;
    try {
      await api({ action: "post_message", name, text: text.slice(0, 150) });
      e.target.reset(); $("pCount").textContent = "0 / 150"; toast("응원 글을 남겼어요");
      loadFeed();
    } catch (err) { toast(err.message); }
    $("pBtn").disabled = false;
  });

  function ago(t) {
    const s = (Date.now() - t) / 1000;
    return s < 60 ? "방금" : s < 3600 ? Math.floor(s / 60) + "분 전" : s < 86400 ? Math.floor(s / 3600) + "시간 전" : Math.floor(s / 86400) + "일 전";
  }
  let tt = 0;
  function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("show"), 3200); }
  function confetti() {
    const c = ["#00a9e7", "#b2e85f", "#111418", "#0086cc"];
    for (let i = 0; i < 70; i++) {
      const d = document.createElement("div"); d.className = "confetti";
      d.style.cssText = `left:${Math.random() * 100}vw;background:${c[i % 4]};animation-duration:${2 + Math.random() * 2}s;animation-delay:${Math.random() * .4}s`;
      document.body.appendChild(d); setTimeout(() => d.remove(), 5000);
    }
  }

  /* ---------- 서버에서 주기적으로 새로 불러오기 ---------- */
  let loading = false;
  async function loadFeed() {
    if (loading) return;
    loading = true;
    try {
      const { donations, messages } = await api({ action: "feed" });
      renderDonations(donations);
      renderPosts(messages);
    } catch { /* 일시적인 실패는 다음 주기에 다시 시도한다 */ }
    loading = false;
  }
  loadFeed();
  setInterval(() => { if (!document.hidden) loadFeed(); }, Math.max(3, cfg.feedSeconds) * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) loadFeed(); });

  /* ---------- 글자 등장 ---------- */
  for (const el of document.querySelectorAll(".rv")) {
    let i = 0;
    const wrap = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 3) {
          const f = document.createDocumentFragment();
          for (const part of n.textContent.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) { f.append(part); continue; }
            const s = document.createElement("span"); s.className = "w"; s.style.setProperty("--i", i++); s.textContent = part; f.append(s);
          }
          n.replaceWith(f);
        } else if (n.nodeType === 1 && n.classList.contains("mark")) { n.classList.add("w"); n.style.setProperty("--i", i++); }
        else if (n.nodeType === 1 && n.tagName !== "BR") wrap(n);
      }
    };
    wrap(el);
  }
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -10% 0px" });
    document.querySelectorAll(".rv, .fade").forEach((el) => io.observe(el));
  }
})();
