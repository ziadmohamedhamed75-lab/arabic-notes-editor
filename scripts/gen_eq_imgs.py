# توليد صور معادلات صغيرة (زي المعادلات المرسومة في المحرر) لاختبار ملف الوورد
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import os

OUT = "/home/z/my-project/scripts/tmp_docx_test"
os.makedirs(OUT, exist_ok=True)

eqs = {
    "eq_x": r"$x = 2t^2$",
    "eq_ti": r"$t_i = 1\,\mathrm{s}$",
    "eq_tf": r"$t_f = 3\,\mathrm{s}$",
    "eq_xi": r"$x_i = 2 \times (1)^2 = 2\,\mathrm{m}$",
    "eq_xf": r"$x_f = 2 \times (3)^2 = 2 \times 9 = 18\,\mathrm{m}$",
    "eq_dx": r"$\Delta x = x_f - x_i = 16\,\mathrm{m}$",
}

for name, tex in eqs.items():
    fig = plt.figure(figsize=(0.01, 0.01))
    fig.text(0, 0, tex, fontsize=14, color="#1a1a1a")
    fig.savefig(f"{OUT}/{name}.png", dpi=180, transparent=True, bbox_inches="tight", pad_inches=0.04)
    plt.close(fig)
    print("saved", name)
