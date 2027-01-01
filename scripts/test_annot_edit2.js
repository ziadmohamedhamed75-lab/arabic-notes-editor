(() => {
  const c = document.querySelector(".doc-content");
  const results = {};
  const tryType = (host, txt) => {
    const sel = window.getSelection();
    const r = document.createRange();
    r.selectNodeContents(host);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
    host.focus();
    const ok = document.execCommand("insertText", false, txt);
    return ok && host.textContent.includes(txt);
  };
  // F1: هيكل حقيقي كامل — wrap فيها img + annot absolute بخط × span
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
  annot.className = "pdf-annot is-empty";
  annot.setAttribute("contenteditable", "true");
  annot.setAttribute("data-ph", "اكتب هنا...");
  annot.style.left = "35%";
  annot.style.top = "40%";
  const x = document.createElement("span");
  x.className = "pdf-annot-x";
  x.setAttribute("contenteditable", "false");
  x.textContent = "×";
  annot.appendChild(x);
  wrap.appendChild(img);
  wrap.appendChild(annot);
  block.appendChild(wrap);
  c.appendChild(block);
  results.F1_fullStructure = tryType(annot, "F1");
  // F2: نفس الحاجة بس من غير × span
  const annot2 = annot.cloneNode(true);
  annot2.querySelector(".pdf-annot-x")?.remove();
  annot2.textContent = "";
  wrap.appendChild(annot2);
  results.F2_noXSpan = tryType(annot2, "F2");
  // F3: نفس الحاجة بس من غير is-empty
  const annot3 = annot.cloneNode(true);
  annot3.classList.remove("is-empty");
  wrap.appendChild(annot3);
  results.F3_noEmpty = tryType(annot3, "F3");
  // F4: من غير absolute
  const annot4 = annot.cloneNode(true);
  annot4.style.position = "static";
  wrap.appendChild(annot4);
  results.F4_static = tryType(annot4, "F4");
  block.remove();
  return JSON.stringify(results);
})()
