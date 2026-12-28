
(function () {
  "use strict";

  function initEngineG(canvas) {
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Canvas غير صالح");
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("تعذر إنشاء Canvas 2D");

    let source = null;
    let disposed = false;
    let effect = null;

    function check() {
      if (disposed) throw new Error("المحرك تم إيقافه");
    }

    function render() {
      check();
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!source) return;

      ctx.save();

      if (effect === "blur") {
        ctx.filter = "blur(10px)";
      } else if (effect === "glow") {
        ctx.shadowColor = "#ff174f";
        ctx.shadowBlur = 25;
      } else {
        ctx.filter = "none";
        ctx.shadowBlur = 0;
      }

      const scale = Math.min(
        canvas.width / source.width,
        canvas.height / source.height
      );

      const w = source.width * scale;
      const h = source.height * scale;
      const x = (canvas.width - w) / 2;
      const y = (canvas.height - h) / 2;

      ctx.drawImage(source, x, y, w, h);
      ctx.restore();
    }

    return {
      setSourceImage(image) {
        check();
        if (!image || !image.width) {
          throw new Error("الصورة غير صالحة");
        }
        source = image;
        render();
      },

      applyEffect(name) {
        check();
        if (name !== "blur" && name !== "glow") {
          throw new Error("التأثير غير مدعوم: " + name);
        }
        effect = name;
        render();
      },

      keep() {
        check();
        render();
      },

      pass() {
        check();
        render();
      },

      present() {
        check();
        render();
      },

      resize(width, height) {
        check();
        canvas.width = width;
        canvas.height = height;
        render();
      },

      dispose() {
        if (disposed) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        source = null;
        effect = null;
        disposed = true;
      }
    };
  }

  window.initEngineG = initEngineG;
  window.createEngineG = initEngineG;
})();
