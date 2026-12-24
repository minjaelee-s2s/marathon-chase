// 정적 페이지가 만들어진 뒤에 지난 마감을 화면에 반영한다.
const now = Date.now();
for (const e of document.querySelectorAll("[data-deadline]")) {
  if (Date.parse(e.dataset.deadline) <= now) { e.textContent = "접수 기간 지남"; e.className = "state closed"; document.querySelectorAll("[data-until]").forEach(a => a.remove()); }
}
for (const e of document.querySelectorAll("[data-checked]")) {
  const days = Math.floor((now - Date.parse(e.dataset.checked + "T00:00:00+09:00")) / 864e5);
  if (days >= 7) { e.hidden = false; e.textContent = `접수 상태를 확인한 지 ${days}일이 지났습니다. 신청하기 전에 공식 페이지를 먼저 보세요.`; }
}
