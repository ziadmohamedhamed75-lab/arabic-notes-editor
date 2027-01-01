(() => {
  // نحقن مستند قديم فيه مربع الكتابة تحت الصورة (الشكل القديم قبل التحديث)
  const img1 =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#f8fafc" stroke="#334155"/><text x="200" y="110" font-size="30" text-anchor="middle" fill="#0f172a">LEGACY PAGE</text></svg>'
    );
  const html =
    '<div class="pdf-block" contenteditable="false">' +
    '<div class="pdf-img-wrap" contenteditable="false"><img src="' +
    img1 +
    '" draggable="false" /></div>' +
    '<div class="pdf-note" contenteditable="true" spellcheck="false" data-ph="اكتب هنا أي حاجة..."><p>ده كلام قديم محفوظ في المربع</p></div>' +
    "</div>" +
    '<div class="pdf-block" contenteditable="false">' +
    '<div class="pdf-img-wrap" contenteditable="false"><img src="' +
    img1 +
    '" draggable="false" /></div>' +
    '<div class="pdf-note" contenteditable="true" spellcheck="false" data-ph="اكتب هنا أي حاجة..."><br/></div>' +
    "</div>";
  const req = indexedDB.open("ar-doc-editor", 1);
  req.onsuccess = () => {
    const db = req.result;
    try {
      const tx = db.transaction("docs", "readwrite");
      const store = tx.objectStore("docs");
      const doc = {
        id: "legacy-test-doc",
        title: "اختبار المربع القديم",
        html,
        updatedAt: Date.now(),
        createdAt: Date.now(),
      };
      store.put(doc);
    } catch (e) {
      window.__migErr = String(e);
    }
  };
  req.onerror = () => {
    window.__migErr = "db open failed";
  };
  return "injecting";
})()
