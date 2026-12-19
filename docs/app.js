(() => {
  const cfg = window.KARTMANDOO_CONFIG;
  const STORE_KEY = "kartmandoo.donation";
  const $ = (id) => document.getElementById(id);
  const won = (n) => Number(n).toLocaleString("ko-KR");

  let current = null; // { id, donor_name, amount }
  let pollTimer = null;

  async function api(body) {
    const res = await fetch(`${cfg.functionsUrl}/donation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
    return data;
  }

  function show(step) {
    for (const s of ["form", "transfer", "checking", "done"]) $(`step-${s}`).hidden = s !== step;
  }

  function save() {
    if (current) localStorage.setItem(STORE_KEY, JSON.stringify(current));
    else localStorage.removeItem(STORE_KEY);
  }

  function renderTransfer() {
    $("bank").textContent = cfg.bank;
    $("account").textContent = cfg.accountNumber;
    $("holder").textContent = cfg.accountHolder;
    $("t-amount").textContent = `${won(current.amount)}원`;
    $("t-name").textContent = current.donor_name;
    $("transfer-error").textContent = "";
    show("transfer");
  }

  function renderDone() {
    $("d-name").textContent = current.donor_name;
    $("d-amount").textContent = won(current.amount);
    localStorage.removeItem(STORE_KEY); // 완료된 신청은 새로고침해도 다시 띄우지 않는다
    show("done");
  }

  // ---- 1단계 ----
  $("title").textContent = cfg.title;
  document.title = cfg.title;
  $("description").textContent = cfg.description;

  for (const p of cfg.presets) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${won(p)}원`;
    b.onclick = () => { $("amount").value = won(p); };
    $("presets").appendChild(b);
  }

  $("amount").addEventListener("input", (e) => {
    const digits = e.target.value.replace(/[^0-9]/g, "");
    e.target.value = digits ? won(digits) : "";
  });

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("name").value.trim();
    const amount = Number($("amount").value.replace(/[^0-9]/g, ""));
    if (!name) return ($("form-error").textContent = "입금자명을 입력해 주세요.");
    if (!amount || amount < cfg.minAmount || amount > cfg.maxAmount) {
      return ($("form-error").textContent = `금액은 ${won(cfg.minAmount)}원 이상 ${won(cfg.maxAmount)}원 이하로 입력해 주세요.`);
    }
    $("form-error").textContent = "";
    $("form-submit").disabled = true;
    try {
      current = await api({ action: "create", name, amount });
      save();
      renderTransfer();
    } catch (err) {
      $("form-error").textContent = err.message;
    } finally {
      $("form-submit").disabled = false;
    }
  });

  // ---- 2단계 ----
  document.querySelectorAll(".copy").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copy === "account" ? cfg.accountNumber.replace(/-/g, "") : String(current.amount);
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "복사됨";
        setTimeout(() => (btn.textContent = "복사"), 1200);
      } catch { /* 클립보드 권한이 없으면 무시 */ }
    });
  });

  $("restart").onclick = () => { current = null; save(); show("form"); };

  // ---- 3단계: 송금 완료 → 확인 ----
  async function startChecking() {
    clearTimeout(pollTimer);
    show("checking");
    $("checking-timeout").hidden = true;
    document.querySelector("#step-checking .spinner").hidden = false;
    const deadline = Date.now() + cfg.pollSeconds * 1000;

    const tick = async () => {
      try {
        const { status } = await api({ action: "check", id: current.id });
        if (status === "confirmed") {
          renderDone();
          return;
        }
      } catch (err) {
        $("checking-msg").textContent = `확인 중 오류: ${err.message}. 다시 시도하고 있어요.`;
      }
      if (Date.now() < deadline) {
        pollTimer = setTimeout(tick, 3000);
      } else {
        document.querySelector("#step-checking .spinner").hidden = true;
        $("checking-timeout").hidden = false;
      }
    };
    tick();
  }

  $("done").onclick = startChecking;
  $("recheck").onclick = startChecking;
  $("back-to-transfer").onclick = () => { clearTimeout(pollTimer); renderTransfer(); };
  $("new-donation").onclick = () => { current = null; save(); $("form").reset(); show("form"); };

  // 새로고침해도 진행 중인 신청을 이어서 보여 준다.
  try {
    current = JSON.parse(localStorage.getItem(STORE_KEY));
  } catch { current = null; }
  if (current?.id) renderTransfer();
  else show("form");
})();
