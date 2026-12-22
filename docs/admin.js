(() => {
  const cfg = window.KARTMANDOO_CONFIG;
  const TOKEN_KEY = "kartmandoo.admin";
  const $ = (id) => document.getElementById(id);
  const won = (n) => `${Number(n).toLocaleString("ko-KR")}원`;
  const time = (iso) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

  // 사용자 입력이 섞인 값은 반드시 textContent로 넣는다(HTML 삽입 방지).
  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function row(cells) {
    const tr = document.createElement("tr");
    for (const c of cells) {
      const td = document.createElement("td");
      if (c instanceof Node) td.appendChild(c);
      else td.textContent = c ?? "";
      tr.appendChild(td);
    }
    return tr;
  }

  async function api(body) {
    const res = await fetch(`${cfg.functionsUrl}/admin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-token": sessionStorage.getItem(TOKEN_KEY) || "" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error("토큰이 맞지 않는다.");
    if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
    return data;
  }

  // 익명 후원자의 이름 표시. 기본은 별명이고, 별명을 누르면 같은 사람의 후원이 모두 실제 이름으로 바뀐다.
  // 이 화면의 표시만 바뀐다. 서버에 저장하지 않으므로 순위표에는 계속 별명이 나온다.
  const revealed = new Set(); // 실제 이름으로 보고 있는 별명
  let revealAll = false;
  let aliasCells = [];
  // 입금 확인 전이면 별명이 아직 없다. 입금과 맞춰 봐야 하므로 실제 이름을 보여 준다.
  const hasAlias = (d) => d.anonymous && d.alias && d.status === "confirmed";
  const shownName = (d) => (hasAlias(d) && !revealed.has(d.alias) ? d.alias : d.donor_name);
  function paintNames() {
    for (const { d, btn, note } of aliasCells) {
      const real = revealed.has(d.alias);
      btn.textContent = shownName(d);
      btn.title = real ? "별명으로 보기" : "실제 이름으로 보기";
      btn.setAttribute("aria-pressed", String(real));
      note.textContent = real ? ` 익명 · ${d.alias}` : " 익명";
    }
    $("reveal-all").textContent = revealAll ? "익명 모두 별명으로 보기" : "익명 모두 실제 이름으로 보기";
    $("reveal-all").setAttribute("aria-pressed", String(revealAll));
  }
  function nameCell(d) {
    if (!hasAlias(d)) return d.donor_name + (d.anonymous ? " (익명 신청)" : "");
    if (revealAll) revealed.add(d.alias);
    const box = el("span"), btn = el("button", null, "small"), note = el("span", null, "sub");
    btn.onclick = () => {
      if (!revealed.delete(d.alias)) revealed.add(d.alias);
      revealAll = aliasCells.every((c) => revealed.has(c.d.alias));
      paintNames();
    };
    box.append(btn, note);
    aliasCells.push({ d, btn, note });
    return box;
  }
  $("reveal-all").onclick = () => {
    revealAll = !revealAll;
    revealed.clear();
    if (revealAll) for (const c of aliasCells) revealed.add(c.d.alias);
    paintNames();
  };

  async function load() {
    const { donations, deposits, failed_notifications, messages } = await api({ action: "overview" });
    const confirmed = donations.filter((d) => d.status === "confirmed");
    const pending = donations.filter((d) => d.status === "pending");
    const unmatched = deposits.filter((d) => !d.donation_id);

    $("s-total").textContent = won(confirmed.reduce((s, d) => s + d.amount, 0));
    $("s-count").textContent = `${confirmed.length}건`;
    $("s-pending").textContent = `${pending.length}건`;
    $("s-unmatched").textContent = `${unmatched.length}건`;

    $("unmatched").replaceChildren(...unmatched.map((dep) => {
      const box = el("div", null, "inline");
      const sel = document.createElement("select");
      const placeholder = el("option", "선택");
      placeholder.value = "";
      sel.appendChild(placeholder);
      // 같은 금액 신청을 위에 보여 준다.
      const sorted = [...pending].sort((a, b) => (b.amount === dep.amount) - (a.amount === dep.amount));
      for (const d of sorted) {
        const o = el("option", `${d.donor_name} · ${won(d.amount)} · ${time(d.created_at)}`);
        o.value = d.id;
        sel.appendChild(o);
      }
      const btn = el("button", "연결", "small");
      btn.onclick = () => act({ action: "match", deposit_id: dep.id, donation_id: sel.value }, sel.value);
      // 사이트에서 신청하지 않고 계좌로 바로 보낸 입금은 이름을 적어 후원으로 올린다.
      const adopt = el("button", "새 후원으로 등록", "small");
      adopt.onclick = () => {
        const name = prompt(`${won(dep.amount)} 입금을 후원으로 등록한다.\n토스 앱 거래내역에 나온 보낸 사람 이름을 적는다. (익명으로 올리려면 이름 뒤에 * 를 붙인다)`);
        if (!name?.trim()) return;
        const anonymous = name.trim().endsWith("*");
        act({ action: "adopt", deposit_id: dep.id, name: name.trim().replace(/\*+$/, "").trim(), anonymous });
      };
      box.append(sel, btn, adopt);
      return row([time(dep.received_at), dep.depositor_name ?? "(알림에 없음)", won(dep.amount), dep.raw_text, box]);
    }));

    const depositOf = new Map(deposits.filter((d) => d.donation_id).map((d) => [d.donation_id, d]));
    aliasCells = [];
    $("donations").replaceChildren(...donations.map((d) => {
      const tag = d.status === "confirmed" ? el("span", "확인", "tag ok") : el("span", "대기", "tag wait");
      let action = "";
      const dep = depositOf.get(d.id);
      if (dep) {
        action = el("button", "연결 해제", "small");
        action.onclick = () => confirm(`${shownName(d)} ${won(d.amount)}의 입금 연결을 해제할까?`) && act({ action: "release", deposit_id: dep.id }, true);
      } else if (d.status === "pending") {
        action = el("button", "삭제", "small");
        action.onclick = () => confirm(`${d.donor_name} ${won(d.amount)} 신청을 삭제할까?`) && act({ action: "delete_donation", donation_id: d.id }, true);
      }
      const sent = d.status === "confirmed" ? "" : d.claimed_at ? `누름 ${time(d.checked_at ?? d.claimed_at)}` : "안 누름";
      return row([time(d.created_at), nameCell(d), won(d.amount), tag, sent, action]);
    }));
    paintNames();

    $("messages").replaceChildren(...messages.map((m) => {
      const del = el("button", "삭제", "small");
      del.onclick = () => confirm("이 응원 글을 삭제할까?") && act({ action: "delete_message", message_id: m.id }, true);
      return row([time(m.created_at), m.name || "익명", m.body, del]);
    }));

    $("failed").replaceChildren(...failed_notifications.map((n) => row([time(n.received_at), n.title, n.body])));
    $("updated").textContent = `${new Date().toLocaleTimeString("ko-KR")} 기준`;
  }

  async function act(body, ok = true) {
    if (!ok) return;
    try {
      const r = await api(body);
      if (r.ok === false) alert("처리하지 못했다. 이미 처리됐거나 다른 신청과 연결됐을 수 있다.");
      await load();
    } catch (e) {
      alert(e.message);
    }
  }

  async function enter() {
    try {
      await load();
      $("login").hidden = true;
      $("panel").hidden = false;
    } catch (e) {
      $("login-error").textContent = e.message;
      sessionStorage.removeItem(TOKEN_KEY);
    }
  }

  $("login-btn").onclick = () => { sessionStorage.setItem(TOKEN_KEY, $("token").value.trim()); enter(); };
  $("token").addEventListener("keydown", (e) => e.key === "Enter" && $("login-btn").click());
  $("logout").onclick = () => { sessionStorage.removeItem(TOKEN_KEY); location.reload(); };
  $("refresh").onclick = () => load().catch((e) => alert(e.message));

  $("add-btn").onclick = async () => {
    const amount = Number($("add-amount").value.replace(/[^0-9]/g, ""));
    try {
      const r = await api({ action: "add_deposit", name: $("add-name").value, amount });
      $("add-msg").textContent = r.matched_donation ? "추가했고 신청과 자동으로 연결됐다." : "추가했다. 연결 안 된 입금 목록에서 직접 연결한다.";
      $("add-name").value = $("add-amount").value = "";
      await load();
    } catch (e) {
      $("add-msg").textContent = e.message;
    }
  };

  $("p-btn").onclick = async () => {
    try {
      const r = await api({ action: "parse", title: $("p-title").value, text: $("p-text").value });
      $("p-out").hidden = false;
      $("p-out").textContent = r.parsed ? `금액: ${won(r.parsed.amount)}\n입금자명: ${r.parsed.name ?? "(못 읽음)"}` : "입금 알림으로 인식하지 못했다.";
    } catch (e) {
      alert(e.message);
    }
  };

  if (sessionStorage.getItem(TOKEN_KEY)) enter();
  setInterval(() => !$("panel").hidden && load().catch(() => {}), 30000);
})();
