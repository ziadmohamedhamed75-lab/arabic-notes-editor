(() => {
  const c = document.querySelector(".doc-content");
  const old = c.querySelectorAll(".pdf-block").length;
  // هيكل حقيقي: img + annot + × أخو الملاحظة جوه الغلاف — لوحده
  const block = document.createElement("div");
  block.className = "pdf-block";
  block.setAttribute("contenteditable", "false");
  const wrap = document.createElement("div");
  wrap.className = "pdf-img-wrap";
  wrap.setAttribute("contenteditable", "false");
  const img = document.createElement("img");
  img.src =
    "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
  const annot = document.createElement("div");
  annot.className = "pdf-annot";
  annot.setAttribute("contenteditable", "true");
  annot.style.left = "35%";
  annot.style.top = "40%";
  const x = document.createElement("span");
  x.className = "pdf-annot-x";
  x.setAttribute("contenteditable", "false");
  x.textContent = "×";
  x.style.left = "calc(35% - 8px)";
  x.style.top = "calc(40% - 8px)";
  wrap.appendChild(img);
  wrap.appendChild(annot);
  wrap.appendChild(x);
  block.appendChild(wrap);
  c.appendChild(block);
  const sel = window.getSelection();
  const r = document.createRange();
  r.selectNodeContents(annot);
  r.collapse(false);
  sel.removeAllRanges();
  sel.addRange(r);
  annot.focus();
  const ok = document.execCommand("insertText", false, "XYZ");
  const res = {
    ok,
    annotText: annot.textContent.trim(),
    isCE: annot.isContentEditable,
    blocksBefore: old,
  };
  block.remove();
  return JSON.stringify(res);
})()
