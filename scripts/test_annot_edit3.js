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
  const block = document.createElement("div");
  block.className = "pdf-block";
  block.setAttribute("contenteditable", "false");
  const wrap = document.createElement("div");
  wrap.className = "pdf-img-wrap";
  wrap.setAttribute("contenteditable", "false");
  const img = document.createElement("img");
  img.src =
    "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
  wrap.appendChild(img);
  const mkAnnot = () => {
    const a = document.createElement("div");
    a.className = "pdf-annot";
    a.setAttribute("contenteditable", "true");
    a.style.left = "35%";
    a.style.top = "40%";
    return a;
  };
  const mkX = (a, style) => {
    const x = document.createElement("span");
    x.className = "pdf-annot-x";
    x.setAttribute("contenteditable", "false");
    x.textContent = "×";
    if (style) x.style.cssText = style;
    return x;
  };
  // F5: × جوه الملاحظة بس out-of-flow (position absolute)
  {
    const a = mkAnnot();
    const x = mkX(a);
    x.style.position = "absolute";
    x.style.top = "-8px";
    x.style.left = "-8px";
    a.appendChild(x);
    wrap.appendChild(a);
    results.F5_absXInside = tryType(a, "F5");
  }
  // F6: × أصلاً بره الملاحظة — أخوها جوه الغلاف
  {
    const a = mkAnnot();
    const x = mkX(a);
    x.style.position = "absolute";
    x.style.left = "calc(35% - 8px)";
    x.style.top = "calc(40% - 8px)";
    wrap.appendChild(a);
    wrap.appendChild(x);
    results.F6_xSibling = tryType(a, "F6");
  }
  block.remove();
  return JSON.stringify(results);
})()
