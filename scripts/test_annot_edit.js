(() => {
  const c = document.querySelector(".doc-content");
  const mk = (ce) => {
    const d = document.createElement("div");
    if (ce !== null) d.setAttribute("contenteditable", ce);
    return d;
  };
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
  // T1: block(false) > annot(true)
  const b1 = mk("false");
  const a1 = mk("true");
  b1.appendChild(a1);
  c.appendChild(b1);
  results.T1_plain = tryType(a1, "T1");
  // T2: block(false) > overflow-hidden > annot(true)
  const b2 = mk("false");
  const w2 = document.createElement("div");
  w2.style.overflow = "hidden";
  const a2 = mk("true");
  w2.appendChild(a2);
  b2.appendChild(w2);
  c.appendChild(b2);
  results.T2_overflowHidden = tryType(a2, "T2");
  // T3: block(false) > relative > annot(true)
  const b3 = mk("false");
  const w3 = document.createElement("div");
  w3.style.position = "relative";
  const a3 = mk("true");
  w3.appendChild(a3);
  b3.appendChild(w3);
  c.appendChild(b3);
  results.T3_relative = tryType(a3, "T3");
  // T4: block(false) > wrap(false) > annot(true)
  const b4 = mk("false");
  const w4 = mk("false");
  const a4 = mk("true");
  w4.appendChild(a4);
  b4.appendChild(w4);
  c.appendChild(b4);
  results.T4_doubleFalse = tryType(a4, "T4");
  // cleanup
  [b1, b2, b3, b4].forEach((b) => b.remove());
  return JSON.stringify(results);
})()
