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
  // 구형 브라우저나 네트워크 문제로 끝내 못 뜨면, 간단한 꽃가루와 문구로라도 알린다.
  function celebrate(ev) {
    if (window.KartFx) return window.KartFx.celebrate(ev);
    const q = (window.__kartFxQueue = window.__kartFxQueue || []);
    q.push(ev);
    setTimeout(() => {
      const i = window.KartFx ? -1 : q.indexOf(ev);
      if (i < 0) return;
      q.splice(i, 1);
      confetti();
      if (ev.mine) toast(`${ev.name}님, ${won(ev.amount)} 고마워요!`);
    }, 4000);
  }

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
  const demoAliases = ["질주하는 수달", "응원하는 펭귄", "조립하는 고양이", "탐험하는 거북이", "노래하는 고래"];
  const demoAlias = new Map(); // 실제 이름 → 별명
  const aliasFor = (name) => {
    const n = demoAlias.size;
    if (!demoAlias.has(name)) demoAlias.set(name, demoAliases[n % 5] + (n < 5 ? "" : ` ${n}`));
    return demoAlias.get(name);
  };
  async function demoApi(body) {
    const now = new Date().toISOString();
    if (body.action === "create") {
      const d = { id: "demo-" + ++demo.n, donor_name: body.name, amount: body.amount, anonymous: !!body.anonymous, checks: 0 };
      demo.pending.set(d.id, d);
      return { id: d.id, donor_name: d.donor_name, amount: d.amount };
    }
    if (body.action === "check") {
      const d = demo.pending.get(body.id);
      if (!d) throw new Error("신청을 찾을 수 없어요.");
      if (++d.checks < 2) return { status: "pending" };
      demo.pending.delete(d.id);
      demo.donations.unshift({ id: d.id, name: d.anonymous ? aliasFor(d.donor_name) : d.donor_name, anonymous: d.anonymous, amount: d.amount, at: now });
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
  // 움직임 줄이기 설정을 켠 사람에게는 저절로 넘기지 않는다. 눌러서 넘기는 것은 그대로 된다.
  const calmMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const autoStep = () => { clearInterval(stepTimer); if (calmMotion?.matches) return; stepTimer = setInterval(() => setStep((stepIdx + 1) % stepEls.length), 4200); };
  calmMotion?.addEventListener?.("change", autoStep);
  stepEls.forEach((li, i) => li.addEventListener("click", () => { setStep(i); autoStep(); }));
  autoStep();

  /* ---------- 후원 신청 → 송금 → 확인 ---------- */
  let current = null; // { id, donor_name, amount }
  let pollTimer = 0;
  let lastConfirmedId = null;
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

  $("minGift").textContent = won(cfg.minAmount);
  $("dAmount").placeholder = won(cfg.minAmount) + " 이상";
  for (const p of cfg.presets) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = won(p);
    b.addEventListener("click", () => { $("dAmount").value = Number(p).toLocaleString("ko-KR"); });
    $("presets").appendChild(b);
  }
  $("dAmount").addEventListener("input", (e) => {
    if (!/^[0-9,]*$/.test(e.target.value)) return;
    const digits = e.target.value.replaceAll(",", "");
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
    const raw = $("dAmount").value.replaceAll(",", "");
    const amount = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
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
          const gift = current;
          lastConfirmedId = gift.id;
          $("doneName").textContent = current.donor_name;
          $("doneAmt").textContent = won(current.amount);
          current = null; save(); // 완료된 신청은 새로고침해도 다시 띄우지 않는다
          show("done");
          loadFeed();
          celebrate({ id: gift.id, name: gift.donor_name, amount: gift.amount, mine: true });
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

    // 익명 후원은 서버가 실제 이름 대신 사람마다 다른 별명을 준다. 별명과 똑같은 이름을 적은 실명 후원과는 합치지 않는다.
    // 별명이 없으면(name: null) 한 건씩 따로 센다.
    const keyOf = (d) => (d.name == null ? "x:" + d.id : (d.anonymous ? "a:" : "n:") + d.name.trim());
    const m = new Map();
    for (const d of list) {
      const key = keyOf(d);
      const c = m.get(key) || { key, name: d.name == null ? "익명의 후원자" : d.name.trim(), anonymous: !!d.anonymous, amount: 0, count: 0, last: 0 };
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
      garage.innerHTML = `<div style="display:flex;justify-content:space-between;gap:16px;align-items:start"><div><strong style="font-size:20px">함께 만드는 레이싱 카트</strong><p style="margin:6px 0 0;color:#5e6878;font-size:14px">한 번의 응원이, 출발선에 더 가까워집니다.</p></div><strong id="garagePct" style="font-size:24px;color:#d21c2b;white-space:nowrap"></strong></div><div style="margin-top:16px;border-radius:16px;overflow:hidden;background:#10121a"><svg viewBox="0 0 800 340" role="img" aria-label="후원 비율만큼 붉게 채워지는 레이싱 카트 콘셉트" style="display:block;width:100%;height:auto"><defs><linearGradient id="kartPaint" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ff9a8b"/><stop offset=".25" stop-color="#f42a32"/><stop offset=".65" stop-color="#bd1021"/><stop offset="1" stop-color="#630713"/></linearGradient><linearGradient id="kartCarbon" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#555c68"/><stop offset=".45" stop-color="#1b2029"/><stop offset="1" stop-color="#080a0e"/></linearGradient><radialGradient id="kartLight"><stop stop-color="#ac2631" stop-opacity=".55"/><stop offset="1" stop-color="#10121a" stop-opacity="0"/></radialGradient><radialGradient id="kartRim"><stop stop-color="#f6f7f8"/><stop offset=".35" stop-color="#7c8793"/><stop offset=".7" stop-color="#222936"/><stop offset="1" stop-color="#090b0f"/></radialGradient><clipPath id="garageClip"><rect id="garageFill" x="76" y="0" width="0" height="340"/></clipPath><g id="garageCar"><path d="M76 124 L186 124 L178 144 L83 148 Z" fill="url(#kartPaint)" stroke="#ff8079" stroke-width="2"/><path d="M105 146 L117 206 M160 145 L165 190" stroke="#79808a" stroke-width="7"/><path d="M90 222 Q161 211 215 194 Q266 176 310 176 L395 176 Q441 176 478 198 L639 211 L731 225 L735 243 L99 247 Z" fill="url(#kartCarbon)" stroke="#747e89" stroke-width="2"/><path d="M148 214 Q202 197 242 181 Q267 169 313 169 L388 171 Q430 173 463 194 L590 207 Q655 212 713 226 L713 236 L445 240 L198 237 Z" fill="url(#kartPaint)" stroke="#ff625e" stroke-width="2"/><path d="M229 201 Q286 178 329 181 L397 183 Q421 184 447 201 L389 211 L269 217 Z" fill="#8d0b19"/><path d="M245 198 Q292 180 325 181 L404 185" fill="none" stroke="#ffc4b7" stroke-width="3" opacity=".8"/><path d="M450 205 Q563 208 687 226" fill="none" stroke="#ffb6a5" stroke-width="3" opacity=".75"/><path d="M215 231 L680 232" stroke="#f5e0d8" stroke-width="2" opacity=".7"/><path d="M311 169 Q317 133 349 130 Q377 129 391 158 L408 174 Z" fill="url(#kartCarbon)" stroke="#a2abb4" stroke-width="2"/><path d="M325 160 Q327 139 348 137 Q371 136 377 157 L365 168 L335 167 Z" fill="url(#kartPaint)" stroke="#ff8a81" stroke-width="2"/><path d="M346 147 Q363 143 373 151 L373 158 L350 159 Z" fill="#111821"/><path d="M303 172 Q329 120 383 149 L399 174" fill="none" stroke="#bcc4ce" stroke-width="5"/><path d="M302 173 Q332 125 381 151" fill="none" stroke="#333a44" stroke-width="3"/><path d="M676 235 L751 229 L761 239 L749 248 L674 248 Z" fill="url(#kartCarbon)" stroke="#89939e" stroke-width="2"/><g><circle cx="187" cy="231" r="58" fill="url(#kartCarbon)" stroke="#5a616d" stroke-width="3"/><circle cx="187" cy="231" r="39" fill="#11151b" stroke="#858e99" stroke-width="2"/><circle cx="187" cy="231" r="28" fill="url(#kartRim)"/><circle cx="187" cy="231" r="8" fill="#d2d9df"/><path d="M158 205 Q187 185 216 205" fill="none" stroke="#d6dce1" stroke-width="2" opacity=".55"/></g><g><circle cx="611" cy="231" r="54" fill="url(#kartCarbon)" stroke="#5a616d" stroke-width="3"/><circle cx="611" cy="231" r="37" fill="#11151b" stroke="#858e99" stroke-width="2"/><circle cx="611" cy="231" r="26" fill="url(#kartRim)"/><circle cx="611" cy="231" r="8" fill="#d2d9df"/><path d="M584 207 Q611 188 638 207" fill="none" stroke="#d6dce1" stroke-width="2" opacity=".55"/></g><path d="M403 207 L440 207 L435 220 L399 220 Z" fill="#f3eee8" opacity=".9"/><path d="M410 209 L430 209" stroke="#d31928" stroke-width="3"/></g></defs><rect width="800" height="340" fill="#10121a"/><ellipse cx="410" cy="195" rx="370" ry="150" fill="url(#kartLight)"/><path d="M40 79 L297 79 M470 78 L760 78 M35 97 L214 97 M545 99 L770 99" stroke="#aeb9c8" stroke-width="1" opacity=".14"/><path d="M48 292 Q400 268 758 292" fill="none" stroke="#c42b3c" stroke-width="2" opacity=".5"/><ellipse cx="412" cy="290" rx="330" ry="18" fill="#000" opacity=".55"/><use href="#garageCar" style="filter:grayscale(.7);opacity:.7"/><use href="#garageCar" clip-path="url(#garageClip)"/></svg></div><div style="height:8px;margin-top:14px;border-radius:99px;background:#dce1e8;overflow:hidden"><div id="garageBar" style="height:100%;width:0;background:linear-gradient(90deg,#a70d1d,#ff3845);border-radius:99px;transition:width .7s ease"></div></div><p style="margin:8px 0 16px;color:#657080;font-size:12px">모금 비율을 표현한 콘셉트 이미지이며 실제 제작 진도와는 다릅니다.</p><div style="border-top:1px solid #d5dce9;padding-top:14px"><strong>함께 달리는 후원자 TOP 10</strong><div id="garageNames" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"></div></div>`;
      stats.after(garage);
      const windStyle = document.createElement("style");
      windStyle.textContent = '#supportGarage .race-wind path{stroke:#f4c7cc;stroke-width:1.7;stroke-linecap:round;opacity:0;animation:kartWind var(--wind-time,5s) linear infinite} #supportGarage .race-wind path:nth-child(2n){animation-delay:calc(var(--wind-time,5s)*-.2)} #supportGarage .race-wind path:nth-child(3n){animation-delay:calc(var(--wind-time,5s)*-.4)} #supportGarage .race-wind path:nth-child(4n){animation-delay:calc(var(--wind-time,5s)*-.6)} #supportGarage .race-wind path:nth-child(5n){animation-delay:calc(var(--wind-time,5s)*-.8)} @keyframes kartWind{0%{transform:translateX(100px);opacity:0} 15%,75%{opacity:var(--wind-alpha,.18)} 100%{transform:translateX(-180px);opacity:0}} @media (prefers-reduced-motion:reduce){#supportGarage .race-wind path{animation:none;opacity:.18}}';
      garage.append(windStyle);
      const svg = garage.querySelector("svg");
      const wind = document.createElementNS("http://www.w3.org/2000/svg", "g");
      wind.setAttribute("class", "race-wind");
      wind.setAttribute("aria-hidden", "true");
      wind.innerHTML = '<path d="M50 50h140"/><path d="M500 72h190"/><path d="M200 95h80"/><path d="M610 115h120"/><path d="M20 145h110"/><path d="M530 152h150"/><path d="M70 302h130"/><path d="M490 316h200"/>';
      svg.querySelector(":scope > rect").after(wind);
    }
    if (garage) {
      const windProgress = Math.max(0, Math.min(1, p));
      garage.style.setProperty("--wind-time", (5 - windProgress * 4.2).toFixed(2) + "s");
      garage.style.setProperty("--wind-alpha", (0.18 + windProgress * 0.52).toFixed(2));
      garage.querySelector("#garagePct").textContent = (Math.max(0, p) * 100).toFixed(2) + "%"; garage.querySelector("#garageFill").setAttribute("width", Math.max(0, p) * 685); garage.querySelector("#garageBar").style.width = (Math.max(0, p) * 100) + "%";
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
        ? `<tr class="r${i + 1} ${newKeys.has(r.key) ? "hit" : ""}"><td><span class="rk">${i + 1}</span></td><td class="nm">${esc(r.name)}${r.anonymous ? "<small>익명</small>" : ""}${r.count > 1 ? `<small>${r.count}회</small>` : ""}</td><td class="am num">${won(r.amount)}</td></tr>`
        : `<tr class="empty"><td><span class="rk">${i + 1}</span></td><td class="nm">-</td><td></td></tr>`;
    }
    $("rankBody").innerHTML = rows;
    // 다른 사람의 후원도 이 화면에서 터뜨린다. 오래된 것부터. 내 후원은 이미 터뜨렸으면 celebrate가 건너뛴다.
    for (const d of [...fresh].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) celebrate({ id: d.id, name: d.name, amount: d.amount });
    if (fresh.length) {
      const d = fresh.find(item => item.id !== lastConfirmedId);
      if (d) toast(`${d.name == null ? "익명의 후원자" : d.name}님이 ${won(d.amount)} 후원했어요`);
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
    if (calmMotion?.matches) return;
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
