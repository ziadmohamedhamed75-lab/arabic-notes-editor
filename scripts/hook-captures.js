/* خطافة كانفاسات التصدير — نسخة مطورة: بينسخ بكسلات الكانفاس لحظة الالتقاط
 * (المصدّر بيصفّر الكانفاس بعد الاستخدام فلازم نسخة فورية) */
(() => {
  window.__caps = [];
  const snapshot = (src) => {
    try {
      if (!src || !src.width || !src.height) return null;
      const copy = document.createElement("canvas");
      copy.width = src.width;
      copy.height = src.height;
      const cx = copy.getContext("2d");
      cx.fillStyle = "#ffffff";
      cx.fillRect(0, 0, copy.width, copy.height);
      cx.drawImage(src, 0, 0);
      return copy;
    } catch {
      return null;
    }
  };
  const origToBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
    const cp = snapshot(this);
    if (cp) window.__caps.push(cp);
    return origToBlob.call(this, cb, type, q);
  };
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (type, q) {
    const cp = snapshot(this);
    if (cp) window.__caps.push(cp);
    return origToDataURL.call(this, type, q);
  };
  return "hooks v2 installed";
})()
