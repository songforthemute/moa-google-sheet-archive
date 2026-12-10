// Keep fragment links usable even when the guide opens directly from the ZIP folder.
const chapters = Array.from(document.querySelectorAll("main section[id]"));
const links = document.querySelectorAll("nav a[href^='#']");
function markChapter() {
  const atBottom = window.scrollY > 0 &&
    Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
  const active = atBottom ? chapters.at(-1) :
    chapters.findLast(chapter => chapter.getBoundingClientRect().top <= 32) ?? chapters[0];
  for (const link of links) {
    if (link.hash === "#" + active.id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
markChapter();
window.addEventListener("scroll", markChapter, { passive: true });
window.addEventListener("resize", markChapter);
window.addEventListener("archive-preferences", markChapter);
document.fonts.ready.then(markChapter);

for (const button of document.querySelectorAll(".copy")) {
  button.addEventListener("click", async () => {
    const code = button.parentElement.querySelector("code");
    const status = button.parentElement.nextElementSibling;
    const korean = document.documentElement.lang === "ko";
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = korean ? "주소를 복사했어요." : "Address copied.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = korean ? "선택된 주소를 복사해 주세요." : "Copy the selected address.";
    }
  });
}
